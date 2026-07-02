import { prisma } from "./prisma";
import { LEGAL_EDGES } from "@/lib/types";
import type { KnowledgeLinkInputT, KnowledgeObjectType } from "@/lib/types";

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
