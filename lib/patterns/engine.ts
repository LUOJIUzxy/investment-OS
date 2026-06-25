import type { MistakePattern } from "@prisma/client";
import { prisma } from "@/lib/storage/prisma";
import { RULES, type ActionWithReviewAndAsset } from "./rules";
import type { RuleContext } from "./rules";

// ── Exported row type (includes relatedActions for Task 6/7) ──────────────────

export type MistakePatternRow = MistakePattern & {
  relatedActions: { id: string; assetId: string }[];
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function computeSeverity(
  occurrenceCount: number,
  cumulativeImpact: number,
  baseSeverity: "LOW" | "MEDIUM" | "HIGH",
): "LOW" | "MEDIUM" | "HIGH" {
  if (occurrenceCount >= 3 || cumulativeImpact >= 5) return "HIGH";
  if (occurrenceCount >= 2) return "MEDIUM";
  return baseSeverity;
}

// ── Core recompute ────────────────────────────────────────────────────────────

/**
 * Full, deterministic recompute of all MistakePattern rows.
 *
 * 1. Load every action that has a review, sorted by time asc.
 * 2. For each action, build a RuleContext (priorActions = earlier same-asset actions).
 * 3. Run every rule; aggregate per key.
 * 4. Upsert live patterns; delete patterns with 0 occurrences.
 * 5. Return the upserted rows (idempotent — re-running gives identical state).
 */
export async function recomputePatterns(): Promise<MistakePatternRow[]> {
  // Load all reviewed actions sorted ascending by time so we can build priorActions correctly
  const actions = (await prisma.investmentAction.findMany({
    where: { review: { isNot: null } },
    include: { review: true, asset: true },
    orderBy: { time: "asc" },
  })) as ActionWithReviewAndAsset[];

  // Aggregate per rule key
  type Aggregate = {
    occurrenceCount: number;
    cumulativeImpact: number;
    lastSeen: Date;
    relatedActionIds: string[];
  };
  const aggregates = new Map<string, Aggregate>();

  // Process actions in time order, maintaining a per-asset list of prior actions
  const priorByAsset = new Map<string, ActionWithReviewAndAsset[]>();

  for (const action of actions) {
    // review is guaranteed non-null because of the where clause, but TS doesn't know
    const review = action.review!;

    const prior = priorByAsset.get(action.assetId) ?? [];

    const ctx: RuleContext = { action, review, priorActions: prior };

    for (const rule of RULES) {
      if (rule.matches(ctx)) {
        const impact = rule.impact(ctx);
        const existing = aggregates.get(rule.key);
        if (existing) {
          existing.occurrenceCount += 1;
          existing.cumulativeImpact += impact;
          if (action.time > existing.lastSeen) {
            existing.lastSeen = action.time;
          }
          existing.relatedActionIds.push(action.id);
        } else {
          aggregates.set(rule.key, {
            occurrenceCount: 1,
            cumulativeImpact: impact,
            lastSeen: action.time,
            relatedActionIds: [action.id],
          });
        }
      }
    }

    // Add this action to prior list for its asset (for future actions in the loop)
    prior.push(action);
    priorByAsset.set(action.assetId, prior);
  }

  // Determine which pattern keys fired vs. which exist in DB with 0 hits
  const allRuleKeys = RULES.map((r) => r.key);
  const firedKeys = new Set(aggregates.keys());
  const unfiredKeys = allRuleKeys.filter((k) => !firedKeys.has(k));

  // Delete patterns that got 0 occurrences this run
  if (unfiredKeys.length > 0) {
    await prisma.mistakePattern.deleteMany({
      where: { key: { in: unfiredKeys } },
    });
  }

  // Upsert live patterns
  const results: MistakePatternRow[] = [];

  for (const rule of RULES) {
    const agg = aggregates.get(rule.key);
    if (!agg) continue; // 0 occurrences — already deleted above

    const severity = computeSeverity(
      agg.occurrenceCount,
      agg.cumulativeImpact,
      rule.baseSeverity,
    );

    const row = await prisma.mistakePattern.upsert({
      where: { key: rule.key },
      create: {
        key: rule.key,
        name: rule.name,
        description: rule.description,
        severity,
        occurrenceCount: agg.occurrenceCount,
        cumulativeImpact: agg.cumulativeImpact,
        lastSeen: agg.lastSeen,
        // CREATE path: Prisma's nested create does not accept `set` (update-only).
        // For a fresh row `connect` is equivalent to `set` — both establish exactly
        // these relations with nothing to replace. The UPDATE path below uses `set`
        // (the spec's requirement) where replace-vs-append actually matters.
        relatedActions: {
          connect: agg.relatedActionIds.map((id) => ({ id })),
        },
      },
      update: {
        name: rule.name,
        description: rule.description,
        severity,
        occurrenceCount: agg.occurrenceCount,
        cumulativeImpact: agg.cumulativeImpact,
        lastSeen: agg.lastSeen,
        relatedActions: {
          set: agg.relatedActionIds.map((id) => ({ id })),
        },
      },
      include: {
        relatedActions: { select: { id: true, assetId: true } },
      },
    });

    results.push(row as MistakePatternRow);
  }

  return results;
}

/**
 * Thin wrapper: re-runs the full recompute.
 * At MVP scale, full recompute is cheap and guarantees idempotency.
 */
export async function detectForReviewedAction(
  _actionId: string,
): Promise<MistakePatternRow[]> {
  return recomputePatterns();
}
