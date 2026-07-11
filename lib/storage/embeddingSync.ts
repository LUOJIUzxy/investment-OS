import crypto from "node:crypto";
import { getEmbeddingProvider } from "@/lib/ai/embeddings";
import { getEmbedding, upsertEmbedding } from "./nodeEmbeddings";

export function contentHash(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
}

export async function syncEmbedding(
  nodeType: string,
  nodeId: string,
  text: string,
): Promise<void> {
  const hash = contentHash(text);
  const existing = await getEmbedding(nodeType, nodeId);
  if (existing?.contentHash === hash) return; // already up-to-date

  const provider = getEmbeddingProvider();
  const vector = await provider.embed(text).catch(() => null);
  if (!vector) return; // NullProvider or failure — leave node un-embedded

  await upsertEmbedding(
    nodeType,
    nodeId,
    vector,
    hash,
    provider.model,
    provider.dims,
  );
}
