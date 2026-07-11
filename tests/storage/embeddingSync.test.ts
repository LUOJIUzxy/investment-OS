import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { prisma } from "@/lib/storage/prisma";

// Mock the embedding provider so tests don't need transformers.js
vi.mock("@/lib/ai/embeddings/index", () => ({
  getEmbeddingProvider: vi.fn().mockReturnValue({
    model: "mock-model",
    dims: 3,
    embed: vi.fn().mockResolvedValue(new Float32Array([0.1, 0.2, 0.3])),
  }),
}));

beforeEach(async () => {
  await prisma.nodeEmbedding.deleteMany();
});
afterEach(() => {
  vi.clearAllMocks();
});

describe("syncEmbedding", () => {
  it("creates an embedding for a new node", async () => {
    const { syncEmbedding } = await import("@/lib/storage/embeddingSync");
    await syncEmbedding("INSIGHT", "node-1", "hello world");
    const row = await prisma.nodeEmbedding.findUnique({
      where: { nodeType_nodeId: { nodeType: "INSIGHT", nodeId: "node-1" } },
    });
    expect(row).not.toBeNull();
    expect(row!.model).toBe("mock-model");
  });

  it("skips re-embedding when contentHash matches", async () => {
    const { syncEmbedding } = await import("@/lib/storage/embeddingSync");
    const { getEmbeddingProvider } = await import("@/lib/ai/embeddings/index");
    const mockEmbed = (getEmbeddingProvider as ReturnType<typeof vi.fn>)()
      .embed;

    await syncEmbedding("INSIGHT", "node-2", "same text");
    await syncEmbedding("INSIGHT", "node-2", "same text"); // second call, same content
    // embed should only have been called once
    expect(mockEmbed).toHaveBeenCalledTimes(1);
  });

  it("re-embeds when content changes (different hash)", async () => {
    const { syncEmbedding } = await import("@/lib/storage/embeddingSync");
    const { getEmbeddingProvider } = await import("@/lib/ai/embeddings/index");
    const mockEmbed = (getEmbeddingProvider as ReturnType<typeof vi.fn>)()
      .embed;

    await syncEmbedding("INSIGHT", "node-3", "first content");
    await syncEmbedding("INSIGHT", "node-3", "changed content");
    expect(mockEmbed).toHaveBeenCalledTimes(2);
  });

  it("does NOT throw when embed returns null (best-effort)", async () => {
    const { getEmbeddingProvider } = await import("@/lib/ai/embeddings/index");
    (getEmbeddingProvider as ReturnType<typeof vi.fn>).mockReturnValueOnce({
      model: "null-model",
      dims: 0,
      embed: vi.fn().mockResolvedValue(null),
    });
    const { syncEmbedding } = await import("@/lib/storage/embeddingSync");
    await expect(
      syncEmbedding("INSIGHT", "node-4", "text"),
    ).resolves.not.toThrow();
  });
});
