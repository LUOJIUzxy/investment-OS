import { prisma } from "./prisma";
import { LEGAL_EDGES } from "@/lib/types";
import type { KnowledgeLinkInputT } from "@/lib/types";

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
