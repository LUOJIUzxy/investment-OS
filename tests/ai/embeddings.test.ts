import { describe, it, expect } from "vitest";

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
    delete process.env.EMBEDDING_PROVIDER;
  });
});
