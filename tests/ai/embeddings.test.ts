import { describe, it, expect, vi, afterEach } from "vitest";

// Mock before any import of @huggingface/transformers so the singleton
// never tries to download the model.
vi.mock("@huggingface/transformers", () => ({
  pipeline: vi.fn().mockResolvedValue(
    vi.fn().mockResolvedValue({
      data: new Float32Array(384).fill(0.1),
    }),
  ),
}));

afterEach(() => {
  vi.resetModules();
  process.env.EMBEDDING_PROVIDER = "none"; // restore global test default (vitest.config.ts)
});

describe("NullEmbeddingProvider", () => {
  it("embed returns null", async () => {
    const { NullEmbeddingProvider } = await import("@/lib/ai/embeddings/null");
    const p = new NullEmbeddingProvider();
    expect(await p.embed("hello")).toBeNull();
  });

  it("has model='null' and dims=0", async () => {
    const { NullEmbeddingProvider } = await import("@/lib/ai/embeddings/null");
    const p = new NullEmbeddingProvider();
    expect(p.model).toBe("null");
    expect(p.dims).toBe(0);
  });
});

describe("getEmbeddingProvider", () => {
  it("returns NullEmbeddingProvider when EMBEDDING_PROVIDER=none", async () => {
    process.env.EMBEDDING_PROVIDER = "none";
    const { getEmbeddingProvider } = await import("@/lib/ai/embeddings/index");
    const p = getEmbeddingProvider();
    expect(p.model).toBe("null");
  });
});

describe("TransformersEmbeddingProvider", () => {
  it("embed returns Float32Array of length 384", async () => {
    const { TransformersEmbeddingProvider } =
      await import("@/lib/ai/embeddings/transformers");
    const p = new TransformersEmbeddingProvider();
    const result = await p.embed("test text");
    expect(result).toBeInstanceOf(Float32Array);
    expect(result!.length).toBe(384);
  });

  it("embed returns null when pipeline throws", async () => {
    const { pipeline } = await import("@huggingface/transformers");
    (pipeline as ReturnType<typeof vi.fn>).mockResolvedValueOnce(
      vi.fn().mockRejectedValueOnce(new Error("network error")),
    );
    const { TransformersEmbeddingProvider } =
      await import("@/lib/ai/embeddings/transformers");
    const p = new TransformersEmbeddingProvider();
    expect(await p.embed("test")).toBeNull();
  });

  it("getEmbeddingProvider returns TransformersEmbeddingProvider by default", async () => {
    delete process.env.EMBEDDING_PROVIDER; // test: no env var → default (Transformers)
    const { getEmbeddingProvider } = await import("@/lib/ai/embeddings/index");
    const p = getEmbeddingProvider();
    expect(p.model).toBe("Xenova/all-MiniLM-L6-v2");
    expect(p.dims).toBe(384);
  });
});
