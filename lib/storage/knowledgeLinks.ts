import { prisma } from "./prisma";
import { LEGAL_EDGES } from "@/lib/types";
import type { KnowledgeLinkInputT, KnowledgeObjectType } from "@/lib/types";
import { parseIds } from "./json";

const LEGAL = new Set<string>(LEGAL_EDGES);

/** Throws if the (source, relation, target) triple is not legal. RELATED_TO is
 * always allowed (catch-all); every other relation must be in LEGAL_EDGES. */
function assertLegal(input: KnowledgeLinkInputT): void {
  if (
    input.sourceType === input.targetType &&
    input.sourceId === input.targetId
  ) {
    throw new Error("KnowledgeLink cannot be a self-link");
  }
  if (input.relationType === "RELATED_TO") return;
  const key = `${input.sourceType} ${input.relationType} ${input.targetType}`;
  if (!LEGAL.has(key)) {
    throw new Error(`"${key}" is not a legal knowledge edge`);
  }
}

/** Create an edge. Idempotent on the unique key: a duplicate returns the
 * existing row UNCHANGED — edge metadata (reason/confidenceScore) is immutable
 * after first write this phase; revising edges is Phase 3 (F3). Edges are NOT
 * referentially validated at write: createLink does not check the endpoints
 * exist. This is deliberate and symmetric — readers (getRelatedKnowledge)
 * tolerate dangling endpoints by falling back to an id slice (F5). */
export async function createLink(input: KnowledgeLinkInputT) {
  assertLegal(input);
  const where = {
    sourceType_sourceId_targetType_targetId_relationType: {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      targetType: input.targetType,
      targetId: input.targetId,
      relationType: input.relationType,
    },
  };
  const existing = await prisma.knowledgeLink.findUnique({ where });
  if (existing) return existing;
  return prisma.knowledgeLink.create({ data: input });
}

/** All links where the node is the source OR the target. */
export function getLinksFor(type: string, id: string) {
  return prisma.knowledgeLink.findMany({
    where: {
      OR: [
        { sourceType: type, sourceId: id },
        { targetType: type, targetId: id },
      ],
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
}

/** Cascade helper: delete every edge touching a node. Returns the count removed. */
export async function deleteLinksFor(
  type: string,
  id: string,
): Promise<number> {
  const res = await prisma.knowledgeLink.deleteMany({
    where: {
      OR: [
        { sourceType: type, sourceId: id },
        { targetType: type, targetId: id },
      ],
    },
  });
  return res.count;
}

export interface RelatedNode {
  linkId: string;
  relationType: string;
  reason: string | null;
  confidenceScore: number | null;
  direction: "out" | "in";
  node: { type: string; id: string; label: string };
}

/** Resolve a display label for a batch of ids of one object type. Missing rows
 * resolve to a short id slice (dangling edge — tolerated, not hidden). */
async function labelsFor(
  type: string,
  ids: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const where = { id: { in: ids } } as const;
  switch (type) {
    case "INSIGHT": {
      for (const r of await prisma.investmentInsight.findMany({
        where,
        select: { id: true, title: true },
      }))
        out.set(r.id, r.title);
      break;
    }
    case "PRINCIPLE": {
      for (const r of await prisma.investmentPrinciple.findMany({
        where,
        select: { id: true, title: true },
      }))
        out.set(r.id, r.title);
      break;
    }
    case "SKILL": {
      for (const r of await prisma.investmentSkill.findMany({
        where,
        select: { id: true, name: true },
      }))
        out.set(r.id, r.name);
      break;
    }
    case "MISTAKE_PATTERN": {
      for (const r of await prisma.mistakePattern.findMany({
        where,
        select: { id: true, name: true },
      }))
        out.set(r.id, r.name);
      break;
    }
    case "CONVERSATION": {
      for (const r of await prisma.conversation.findMany({
        where,
        select: { id: true, title: true },
      }))
        out.set(r.id, r.title ?? "Conversation");
      break;
    }
    case "ACTION": {
      for (const r of await prisma.investmentAction.findMany({
        where,
        select: { id: true, asset: { select: { name: true } } },
      }))
        out.set(r.id, r.asset.name);
      break;
    }
    case "REVIEW": {
      for (const r of await prisma.investmentReview.findMany({
        where,
        select: { id: true },
      }))
        out.set(r.id, `Review ${r.id.slice(0, 8)}`);
      break;
    }
    case "JOURNAL": {
      for (const r of await prisma.investmentJournal.findMany({
        where,
        select: { id: true, title: true },
      }))
        out.set(r.id, r.title);
      break;
    }
    case "DECISION_CHECK": {
      for (const r of await prisma.decisionCheck.findMany({
        where,
        select: { id: true, summary: true },
      }))
        out.set(r.id, r.summary.slice(0, 60));
      break;
    }
    default:
      break; // CONVERSATION_MESSAGE etc. — fall through to id slice
  }
  for (const id of ids) if (!out.has(id)) out.set(id, id.slice(0, 8));
  return out;
}

/** 1-hop neighbors of a node, hydrated with a display label. */
export async function getRelatedKnowledge(
  type: string,
  id: string,
): Promise<RelatedNode[]> {
  const links = await getLinksFor(type, id);
  // The neighbor is whichever end is NOT (type,id).
  const neighbors = links.map((l) => {
    const out = l.sourceType === type && l.sourceId === id;
    return {
      link: l,
      direction: (out ? "out" : "in") as "out" | "in",
      neighborType: out ? l.targetType : l.sourceType,
      neighborId: out ? l.targetId : l.sourceId,
    };
  });
  // Batch label lookups per neighbor type.
  const byType = new Map<string, string[]>();
  for (const n of neighbors) {
    byType.set(n.neighborType, [
      ...(byType.get(n.neighborType) ?? []),
      n.neighborId,
    ]);
  }
  const labelMaps = new Map<string, Map<string, string>>();
  for (const [t, ids] of byType) labelMaps.set(t, await labelsFor(t, ids));
  return neighbors.map((n) => ({
    linkId: n.link.id,
    relationType: n.link.relationType,
    reason: n.link.reason,
    confidenceScore: n.link.confidenceScore,
    direction: n.direction,
    node: {
      type: n.neighborType,
      id: n.neighborId,
      label:
        labelMaps.get(n.neighborType)?.get(n.neighborId) ??
        n.neighborId.slice(0, 8),
    },
  }));
}

// ---------------------------------------------------------------------------
// Shared relation-array → KnowledgeLinkInputT mapping (AD-17)
// Used by BOTH the dual-write helpers in insights.ts / principles.ts AND
// backfillKnowledgeLinks, so freshly-written and backfilled edges are
// byte-identical.
// ---------------------------------------------------------------------------

/** Optional relation-id arrays from an Insight row or InsightInputT. */
export interface InsightRelationArrays {
  relatedConversationIds?: string[];
  relatedPrincipleIds?: string[];
  relatedActionIds?: string[];
  relatedReviewIds?: string[];
  relatedJournalIds?: string[];
  relatedSkillIds?: string[];
  relatedInsightIds?: string[];
}

/** Optional relation-id arrays from a Principle row or PrincipleInputT. */
export interface PrincipleRelationArrays {
  relatedInsightIds?: string[];
  relatedSkillIds?: string[];
}

/**
 * Build the canonical KnowledgeLinkInputT list for an Insight entity.
 *
 * Canonical mapping (AD-17):
 *   relatedConversationIds[c] → CONVERSATION c   PRODUCED    INSIGHT insightId
 *   relatedPrincipleIds[p]   → INSIGHT insightId  SUPPORTS   PRINCIPLE p
 *   relatedActionIds[a]      → INSIGHT insightId  RELATED_TO ACTION a
 *   relatedReviewIds[r]      → INSIGHT insightId  RELATED_TO REVIEW r
 *   relatedJournalIds[j]     → INSIGHT insightId  RELATED_TO JOURNAL j
 *   relatedSkillIds[s]       → INSIGHT insightId  RELATED_TO SKILL s
 *   relatedInsightIds[i]     → INSIGHT insightId  RELATED_TO INSIGHT i  (self filtered)
 */
export function insightLinkInputs(
  insightId: string,
  arrays: InsightRelationArrays,
): KnowledgeLinkInputT[] {
  const out: KnowledgeLinkInputT[] = [];
  for (const c of arrays.relatedConversationIds ?? []) {
    out.push({
      sourceType: "CONVERSATION",
      sourceId: c,
      targetType: "INSIGHT",
      targetId: insightId,
      relationType: "PRODUCED",
    });
  }
  for (const p of arrays.relatedPrincipleIds ?? []) {
    out.push({
      sourceType: "INSIGHT",
      sourceId: insightId,
      targetType: "PRINCIPLE",
      targetId: p,
      relationType: "SUPPORTS",
    });
  }
  for (const a of arrays.relatedActionIds ?? []) {
    out.push({
      sourceType: "INSIGHT",
      sourceId: insightId,
      targetType: "ACTION",
      targetId: a,
      relationType: "RELATED_TO",
    });
  }
  for (const r of arrays.relatedReviewIds ?? []) {
    out.push({
      sourceType: "INSIGHT",
      sourceId: insightId,
      targetType: "REVIEW",
      targetId: r,
      relationType: "RELATED_TO",
    });
  }
  for (const j of arrays.relatedJournalIds ?? []) {
    out.push({
      sourceType: "INSIGHT",
      sourceId: insightId,
      targetType: "JOURNAL",
      targetId: j,
      relationType: "RELATED_TO",
    });
  }
  for (const s of arrays.relatedSkillIds ?? []) {
    out.push({
      sourceType: "INSIGHT",
      sourceId: insightId,
      targetType: "SKILL",
      targetId: s,
      relationType: "RELATED_TO",
    });
  }
  for (const i of arrays.relatedInsightIds ?? []) {
    if (i === insightId) continue; // self-links are illegal; createLink would throw
    out.push({
      sourceType: "INSIGHT",
      sourceId: insightId,
      targetType: "INSIGHT",
      targetId: i,
      relationType: "RELATED_TO",
    });
  }
  return out;
}

/**
 * Build the canonical KnowledgeLinkInputT list for a Principle entity.
 *
 * Canonical mapping (AD-17):
 *   relatedInsightIds[i] → INSIGHT i  SUPPORTS    PRINCIPLE principleId
 *   relatedSkillIds[s]   → SKILL s    IMPLEMENTS  PRINCIPLE principleId
 */
export function principleLinkInputs(
  principleId: string,
  arrays: PrincipleRelationArrays,
): KnowledgeLinkInputT[] {
  const out: KnowledgeLinkInputT[] = [];
  for (const i of arrays.relatedInsightIds ?? []) {
    out.push({
      sourceType: "INSIGHT",
      sourceId: i,
      targetType: "PRINCIPLE",
      targetId: principleId,
      relationType: "SUPPORTS",
    });
  }
  for (const s of arrays.relatedSkillIds ?? []) {
    out.push({
      sourceType: "SKILL",
      sourceId: s,
      targetType: "PRINCIPLE",
      targetId: principleId,
      relationType: "IMPLEMENTS",
    });
  }
  return out;
}

/** Idempotently persist a list of KnowledgeLink edges via createLink.
 * Safe to call on every write — createLink's unique-key short-circuit
 * makes re-saves and double-clicks harmless. */
export async function syncLinks(inputs: KnowledgeLinkInputT[]): Promise<void> {
  for (const input of inputs) {
    await createLink(input);
  }
}

/** Backfill legacy AD-9 JSON-string relation arrays into KnowledgeLink edges.
 * Uses the same canonical mapping as the dual-write helpers so backfilled
 * and freshly-written edges are byte-identical. Idempotent via createLink's
 * unique-key short-circuit. */
export async function backfillKnowledgeLinks(): Promise<number> {
  const countBefore = await prisma.knowledgeLink.count();

  const insights = await prisma.investmentInsight.findMany();
  for (const row of insights) {
    await syncLinks(
      insightLinkInputs(row.id, {
        relatedConversationIds: parseIds(row.relatedConversationIds),
        relatedPrincipleIds: parseIds(row.relatedPrincipleIds),
        relatedActionIds: parseIds(row.relatedActionIds),
        relatedReviewIds: parseIds(row.relatedReviewIds),
        relatedJournalIds: parseIds(row.relatedJournalIds),
        relatedSkillIds: parseIds(row.relatedSkillIds),
        relatedInsightIds: parseIds(row.relatedInsightIds),
      }),
    );
  }

  const principles = await prisma.investmentPrinciple.findMany();
  for (const row of principles) {
    await syncLinks(
      principleLinkInputs(row.id, {
        relatedInsightIds: parseIds(row.relatedInsightIds),
        relatedSkillIds: parseIds(row.relatedSkillIds),
      }),
    );
  }

  const skills = await prisma.investmentSkill.findMany();
  for (const row of skills) {
    for (const targetId of parseIds(row.relatedCaseIds)) {
      await createLink({
        sourceType: "SKILL",
        sourceId: row.id,
        targetType: "ACTION",
        targetId,
        relationType: "RELATED_TO",
      });
    }
  }

  return (await prisma.knowledgeLink.count()) - countBefore;
}
