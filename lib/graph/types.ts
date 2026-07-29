/**
 * lib/graph/types.ts — shared vocabulary for the graph view (AD-G2, AD-G3).
 *
 * GraphNode.id is always the composite `${nodeType}:${nodeId}` — the single
 * globally-unique identifier used by both the API and the React Flow canvas.
 */

export type GraphView = "knowledge" | "behavior" | "project";

export interface GraphNode {
  id: string; // composite: `${nodeType}:${nodeId}`
  nodeType: string;
  nodeId: string;
  label: string;
  statusText?: string;
  role?: string; // e.g. "Behavior Pattern" for MISTAKE_PATTERN
}

export interface GraphEdge {
  id: string; // KnowledgeLink.id
  source: string; // GraphNode.id
  target: string; // GraphNode.id
  relationType: string;
  confidenceScore?: number;
}

export interface GraphPayload {
  focalNode: GraphNode;
  nodes: GraphNode[]; // all non-focal nodes in the neighborhood
  edges: GraphEdge[];
}

export interface PositionedNode extends GraphNode {
  x: number;
  y: number;
}

export interface GraphSearchResult {
  nodeType: string;
  nodeId: string;
  title: string;
  statusText?: string;
}

export interface ViewConfig {
  view: GraphView;
  eligibleNodeTypes: string[];
  depthBudget: number;
  layoutType: "radial" | "causal" | "columns";
}
