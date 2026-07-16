import {
  getEmbedding,
  getAllEmbeddings,
  cosineSimilarity,
} from "@/lib/storage/nodeEmbeddings";

export interface LinkSuggestion {
  nodeType: string;
  nodeId: string;
  similarity: number;
}

export async function suggestLinksForNode(
  nodeType: string,
  nodeId: string,
  opts: { threshold?: number; limit?: number } = {},
): Promise<LinkSuggestion[]> {
  const threshold = opts.threshold ?? 0.75;
  const limit = opts.limit ?? 5;

  const source = await getEmbedding(nodeType, nodeId);
  if (!source) return [];

  const allEmbs = await getAllEmbeddings([
    "INSIGHT",
    "PRINCIPLE",
    "SKILL",
    "MISTAKE_PATTERN",
  ]);

  return allEmbs
    .filter((e) => !(e.nodeType === nodeType && e.nodeId === nodeId))
    .map((e) => ({
      nodeType: e.nodeType,
      nodeId: e.nodeId,
      similarity: cosineSimilarity(source.vector, e.vector),
    }))
    .filter((e) => e.similarity >= threshold)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);
}
