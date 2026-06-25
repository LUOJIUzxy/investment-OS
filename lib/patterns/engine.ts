import type { MistakePattern } from "@prisma/client";
import { prisma } from "@/lib/storage/prisma";
import { RULES, type ActionWithReviewAndAsset } from "./rules";
import type { RuleContext } from "./rules";
import { getProvider } from "@/lib/ai";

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

// Seeded rule keys — AI suggestions must not collide with these
const SEEDED_KEYS = new Set(RULES.map((r) => r.key));

/**
 * Full recompute of all MistakePattern rows.
 *
 * opts.withAi (default false): when true and a provider key is available,
 * calls suggestPatterns() after the deterministic rule pass and upserts
 * any novel AI-suggested patterns (keys prefixed with "ai_", deduped,
 * never overwrite seeded keys).
 *
 * Deterministic path (withAi:false) is UNCHANGED from Task 5.
 */
export async function recomputePatterns(opts?: {
  withAi?: boolean;
}): Promise<MistakePatternRow[]> {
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

  // ── AI suggestions (optional, additive) ────────────────────────────────────
  if (opts?.withAi && process.env.ANTHROPIC_API_KEY) {
    try {
      // Build cases from losing/failed reviewed actions
      const losingCases = actions
        .filter((a) => {
          const r = a.review;
          return (
            r &&
            (r.thesisCorrect === false ||
              (r.score !== null && r.score !== undefined && r.score <= 4))
          );
        })
        .map((a) => ({
          action: {
            id: a.id,
            assetName: a.asset?.name ?? null,
            market: a.market,
            actionType: a.actionType,
            strategyType: a.strategyType,
            emotionalState: a.emotionalState,
            reason: a.reason,
            marketContext: a.marketContext,
            confidence: a.confidence,
            stopLoss: a.stopLoss,
          },
          review: {
            score: a.review?.score ?? null,
            thesisCorrect: a.review?.thesisCorrect ?? null,
            whatWentWrong: a.review?.whatWentWrong ?? null,
            behavioralMistakes: a.review?.behavioralMistakes ?? null,
            priceMovement: a.review?.priceMovement ?? null,
            lesson: a.review?.lesson ?? null,
          },
        }));

      if (losingCases.length > 0) {
        const provider = getProvider();
        const suggestions = await provider.suggestPatterns(losingCases);

        // Dedup by key; prefix with "ai_"; skip seeded keys
        const seenAiKeys = new Set<string>();
        for (const suggestion of suggestions) {
          const rawKey = suggestion.key;
          const aiKey = rawKey.startsWith("ai_") ? rawKey : `ai_${rawKey}`;

          // Skip if collides with seeded key or already processed
          if (SEEDED_KEYS.has(rawKey) || SEEDED_KEYS.has(aiKey)) continue;
          if (seenAiKeys.has(aiKey)) continue;
          seenAiKeys.add(aiKey);

          // Validate relatedActionIds exist in our action set
          const actionIds = new Set(actions.map((a) => a.id));
          const validRelatedIds = suggestion.relatedActionIds.filter((id) =>
            actionIds.has(id),
          );

          const row = await prisma.mistakePattern.upsert({
            where: { key: aiKey },
            create: {
              key: aiKey,
              name: suggestion.name,
              description: suggestion.description,
              severity: suggestion.severity,
              occurrenceCount: validRelatedIds.length || 1,
              cumulativeImpact: validRelatedIds.length || 1,
              lastSeen: new Date(),
              relatedActions: {
                connect: validRelatedIds.map((id) => ({ id })),
              },
            },
            update: {
              name: suggestion.name,
              description: suggestion.description,
              severity: suggestion.severity,
              occurrenceCount: validRelatedIds.length || 1,
              cumulativeImpact: validRelatedIds.length || 1,
              lastSeen: new Date(),
              relatedActions: {
                set: validRelatedIds.map((id) => ({ id })),
              },
            },
            include: {
              relatedActions: { select: { id: true, assetId: true } },
            },
          });

          results.push(row as MistakePatternRow);
        }
      }
    } catch (err) {
      console.error("[recomputePatterns] AI suggestion step failed:", err);
      // AI failure must not break the deterministic results
    }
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
