import { getLinksFor, createLink } from "./knowledgeLinks";
import type { KnowledgeObjectType, KnowledgeLinkInputT } from "@/lib/types";

/** A row that participates in a version chain. */
export type Versioned = { id: string; previousVersionId?: string | null };

/**
 * AD-23: the "current" version of an entity is the row with NO successor —
 * i.e. its id is not any row's previousVersionId within the given set.
 * Pure; callers pass the full set of rows of one entity type.
 */
export function filterCurrent<T extends Versioned>(rows: T[]): T[] {
  const superseded = new Set(
    rows.map((r) => r.previousVersionId).filter((v): v is string => v != null),
  );
  return rows.filter((r) => !superseded.has(r.id));
}

/**
 * AD-23: on revise, copy every KnowledgeLink edge incident to the prior
 * version onto the new version id (via createLink — AD-16). The prior
 * version's edges REMAIN (immutable, AD-16d). Idempotent.
 */
export async function carryForwardEdges(
  nodeType: KnowledgeObjectType,
  fromId: string,
  toId: string,
): Promise<void> {
  const links = await getLinksFor(nodeType, fromId);
  for (const l of links) {
    if (l.sourceType === nodeType && l.sourceId === fromId) {
      await createLink({
        sourceType: nodeType,
        sourceId: toId,
        targetType: l.targetType,
        targetId: l.targetId,
        relationType: l.relationType,
        reason: l.reason ?? undefined,
        confidenceScore: l.confidenceScore ?? undefined,
      } as KnowledgeLinkInputT);
    }
    if (l.targetType === nodeType && l.targetId === fromId) {
      await createLink({
        sourceType: l.sourceType,
        sourceId: l.sourceId,
        targetType: nodeType,
        targetId: toId,
        relationType: l.relationType,
        reason: l.reason ?? undefined,
        confidenceScore: l.confidenceScore ?? undefined,
      } as KnowledgeLinkInputT);
    }
  }
}
