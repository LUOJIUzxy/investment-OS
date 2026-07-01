/**
 * lib/knowledgeGraph.ts — Phase 4: BFS traversal over the KnowledgeLink graph.
 * Pure SQLite, no vectors/embeddings/infra (AD-21).
 */
import { getLinksFor } from "@/lib/storage/knowledgeLinks";

/** Relation-type weights for ranking (semantic edges above the RELATED_TO catch-all). */
export const EDGE_WEIGHTS: Record<string, number> = {
  SUPPORTS: 1.0,
  IMPLEMENTS: 1.0,
  PRODUCED: 0.8,
  DERIVED_FROM: 0.8,
  CONFIRMS: 0.7,
  VIOLATES: 0.7,
  CONTRADICTS: 0.6,
  UPDATES: 0.6,
  SUPERSEDES: 0.6,
  RELATED_TO: 0.5,
  MENTIONS: 0.4,
  DEPRECATES: 0.2,
};

export function edgeWeight(relationType: string): number {
  return EDGE_WEIGHTS[relationType] ?? 0.5;
}

/** The node types collected into retrieval context (knowledge layer). */
export const KNOWLEDGE_TYPES = new Set([
  "INSIGHT",
  "PRINCIPLE",
  "SKILL",
  "MISTAKE_PATTERN",
]);

export interface GraphNodeRef {
  type: string;
  id: string;
}
export interface ReachedNode {
  type: string;
  id: string;
  hops: number;
  edgeWeight: number;
}

const key = (type: string, id: string) => `${type}:${id}`;

/**
 * BFS from `seeds` over KnowledgeLink (both directions). Returns the reached
 * KNOWLEDGE-type nodes at hops ≥ 1 (seeds excluded), each with its minimum hop
 * count and the best edge weight on a shortest path. Traverses THROUGH any node
 * type but only collects knowledge types. Cycle-safe; depth- and node-capped.
 *
 * Algorithm: layer-at-a-time BFS. Within a layer, all frontier nodes are
 * scanned first and the best (max) edge weight per newly-discovered neighbor is
 * accumulated in a `layer` Map BEFORE any neighbor is committed to `visited`.
 * This ensures that a node reachable via two edges in the same layer (e.g.
 * RELATED_TO 0.5 AND SUPPORTS 1.0) receives the MAX weight rather than the
 * weight of whichever edge was processed first.
 */
export async function expandKnowledgeGraph(
  seeds: GraphNodeRef[],
  opts: { maxDepth?: number; maxNodes?: number } = {},
): Promise<ReachedNode[]> {
  const maxDepth = opts.maxDepth ?? 2;
  const maxNodes = opts.maxNodes ?? 50;

  const visited = new Set<string>(seeds.map((s) => key(s.type, s.id)));
  const reached = new Map<string, ReachedNode>();
  let frontier: {
    type: string;
    id: string;
    hops: number;
    edgeWeight: number;
  }[] = seeds.map((s) => ({ type: s.type, id: s.id, hops: 0, edgeWeight: 1 }));

  outer: for (let depth = 0; depth < maxDepth && frontier.length > 0; depth++) {
    // Phase 1: scan every frontier node and accumulate best edge weight per
    // newly-discovered neighbor in `layer` (do NOT touch `visited` yet).
    const layer = new Map<
      string,
      { type: string; id: string; hops: number; edgeWeight: number }
    >();
    // Fetch the whole frontier's links in parallel (one round-trip per node,
    // concurrently), then process in-memory — avoids sequential await latency.
    const linkLists = await Promise.all(
      frontier.map((node) => getLinksFor(node.type, node.id)),
    );
    for (let fi = 0; fi < frontier.length; fi++) {
      const node = frontier[fi];
      for (const l of linkLists[fi]) {
        // The neighbor is whichever end is NOT the current node.
        const isOut = l.sourceType === node.type && l.sourceId === node.id;
        const nType = isOut ? l.targetType : l.sourceType;
        const nId = isOut ? l.targetId : l.sourceId;
        const k = key(nType, nId);
        if (visited.has(k)) continue; // already in a previous layer
        const hops = depth + 1;
        const w = edgeWeight(l.relationType);
        const existing = layer.get(k);
        if (!existing || w > existing.edgeWeight) {
          layer.set(k, { type: nType, id: nId, hops, edgeWeight: w });
        }
      }
    }

    // Phase 2: commit the layer — mark visited, build next frontier, collect
    // knowledge-type nodes. Stop the whole traversal if maxNodes is reached.
    const next: typeof frontier = [];
    for (const [k, entry] of layer) {
      visited.add(k);
      next.push(entry);
      if (KNOWLEDGE_TYPES.has(entry.type)) {
        reached.set(k, {
          type: entry.type,
          id: entry.id,
          hops: entry.hops,
          edgeWeight: entry.edgeWeight,
        });
      }
      if (visited.size >= maxNodes) break outer; // strict cap (see maxNodes doc)
    }
    frontier = next;
  }
  return [...reached.values()];
}
