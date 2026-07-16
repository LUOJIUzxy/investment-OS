import { prisma } from "./prisma";

function toFloat32Array(buf: Buffer): Float32Array {
  // slice to guarantee 4-byte alignment — buf.byteOffset may not be aligned
  return new Float32Array(
    buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  );
}

export async function upsertEmbedding(
  nodeType: string,
  nodeId: string,
  vector: Float32Array,
  contentHash: string,
  model: string,
  dims: number,
): Promise<void> {
  const vectorBuf = Buffer.from(
    vector.buffer,
    vector.byteOffset,
    vector.byteLength,
  );
  await prisma.nodeEmbedding.upsert({
    where: { nodeType_nodeId: { nodeType, nodeId } },
    create: {
      nodeType,
      nodeId,
      vector: vectorBuf as any,
      contentHash,
      model,
      dims,
    },
    update: { vector: vectorBuf as any, contentHash, model, dims },
  });
}

export async function getEmbedding(nodeType: string, nodeId: string) {
  const row = await prisma.nodeEmbedding.findUnique({
    where: { nodeType_nodeId: { nodeType, nodeId } },
  });
  if (!row) return null;
  return {
    vector: toFloat32Array(row.vector as Buffer),
    contentHash: row.contentHash,
    model: row.model,
    dims: row.dims,
  };
}

export async function getAllEmbeddings(nodeTypes?: string[]) {
  const rows = await prisma.nodeEmbedding.findMany({
    where: nodeTypes ? { nodeType: { in: nodeTypes } } : undefined,
  });
  return rows.map((r) => ({
    nodeType: r.nodeType,
    nodeId: r.nodeId,
    vector: toFloat32Array(r.vector as Buffer),
  }));
}

export async function deleteEmbedding(
  nodeType: string,
  nodeId: string,
): Promise<void> {
  await prisma.nodeEmbedding.deleteMany({
    where: { nodeType, nodeId },
  });
}

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}
