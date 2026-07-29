import { getLinksFor } from "@/lib/storage/knowledgeLinks";
import { getViewConfig } from "@/lib/graph/views";
import { hydrateNodes } from "@/lib/graph/hydration";
import type {
  GraphView,
  GraphNode,
  GraphEdge,
  GraphPayload,
} from "@/lib/graph/types";

/**
 * Server-side BFS from a focal node over KnowledgeLink, filtered by the active
 * view's eligible node types and depth budget (AD-G2). Layer-at-a-time with
 * parallel getLinksFor calls, mirroring expandKnowledgeGraph — but collects
 * all eligible view types, tracks edges, and hydrates display labels.
 */
export async function fetchNeighborhood(
  focalNodeType: string,
  focalNodeId: string,
  view: GraphView,
): Promise<GraphPayload> {
  const config = getViewConfig(view);
  const eligibleSet = new Set(config.eligibleNodeTypes);
  const focalKey = `${focalNodeType}:${focalNodeId}`;

  const collectedNodeKeys = new Set<string>([focalKey]);
  const collectedNodeList: Array<{ nodeType: string; nodeId: string }> = [
    { nodeType: focalNodeType, nodeId: focalNodeId },
  ];
  const collectedEdges = new Map<
    string,
    {
      linkId: string;
      source: string;
      target: string;
      relationType: string;
      confidenceScore?: number;
    }
  >();

  let frontier = [{ type: focalNodeType, id: focalNodeId }];

  for (
    let depth = 0;
    depth < config.depthBudget && frontier.length > 0;
    depth++
  ) {
    const linkLists = await Promise.all(
      frontier.map((n) => getLinksFor(n.type, n.id)),
    );
    const nextFrontier: typeof frontier = [];

    for (let fi = 0; fi < frontier.length; fi++) {
      const node = frontier[fi];
      for (const link of linkLists[fi]) {
        const isOut =
          link.sourceType === node.type && link.sourceId === node.id;
        const neighborType = isOut ? link.targetType : link.sourceType;
        const neighborId = isOut ? link.targetId : link.sourceId;
        const neighborKey = `${neighborType}:${neighborId}`;

        // Collect edge if both endpoints are eligible (focal is always allowed)
        const srcKey = isOut ? `${node.type}:${node.id}` : neighborKey;
        const tgtKey = isOut ? neighborKey : `${node.type}:${node.id}`;
        const srcEligible =
          srcKey === focalKey ||
          eligibleSet.has(isOut ? node.type : neighborType);
        const tgtEligible =
          tgtKey === focalKey ||
          eligibleSet.has(isOut ? neighborType : node.type);
        if (srcEligible && tgtEligible && !collectedEdges.has(link.id)) {
          collectedEdges.set(link.id, {
            linkId: link.id,
            source: srcKey,
            target: tgtKey,
            relationType: link.relationType,
            confidenceScore: link.confidenceScore ?? undefined,
          });
        }

        // Traverse only to eligible types
        if (!eligibleSet.has(neighborType)) continue;
        if (!collectedNodeKeys.has(neighborKey)) {
          collectedNodeKeys.add(neighborKey);
          collectedNodeList.push({
            nodeType: neighborType,
            nodeId: neighborId,
          });
          nextFrontier.push({ type: neighborType, id: neighborId });
        }
      }
    }
    frontier = nextFrontier;
  }

  const hydrationMap = await hydrateNodes(collectedNodeList);

  const toGraphNode = (nodeType: string, nodeId: string): GraphNode => {
    const key = `${nodeType}:${nodeId}`;
    const data = hydrationMap.get(key) ?? { label: nodeId.slice(0, 8) };
    return {
      id: key,
      nodeType,
      nodeId,
      label: data.label,
      statusText: data.statusText,
      role: data.role,
    };
  };

  const focalNode = toGraphNode(focalNodeType, focalNodeId);
  const otherNodes = collectedNodeList
    .filter((n) => `${n.nodeType}:${n.nodeId}` !== focalKey)
    .map((n) => toGraphNode(n.nodeType, n.nodeId));

  const edges: GraphEdge[] = [...collectedEdges.values()].map((e) => ({
    id: e.linkId,
    source: e.source,
    target: e.target,
    relationType: e.relationType,
    confidenceScore: e.confidenceScore,
  }));

  return { focalNode, nodes: otherNodes, edges };
}
