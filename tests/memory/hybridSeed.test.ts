import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterAll,
  afterEach,
} from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { createPrinciple } from "@/lib/storage/principles";

// Mock the embedding provider to return controlled vectors.
vi.mock("@/lib/ai/embeddings/index", () => ({
  getEmbeddingProvider: vi.fn().mockReturnValue({
    model: "mock",
    dims: 3,
    embed: vi.fn(),
  }),
}));

// Mock getAllEmbeddings so we can control what the vector search sees.
vi.mock("@/lib/storage/nodeEmbeddings", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/storage/nodeEmbeddings")>();
  return { ...actual, getAllEmbeddings: vi.fn() };
});

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
  await prisma.investmentSkill.deleteMany();
  await prisma.mistakePattern.deleteMany();
  await prisma.nodeEmbedding.deleteMany();
});
afterEach(() => vi.clearAllMocks());
afterAll(() => prisma.$disconnect());

describe("hybrid SEED in graphAugmentedKnowledge", () => {
  it("falls back to keyword-only when embedding provider returns null", async () => {
    const { getEmbeddingProvider } = await import("@/lib/ai/embeddings/index");
    (
      getEmbeddingProvider as ReturnType<typeof vi.fn>
    )().embed.mockResolvedValue(null);
    const { getAllEmbeddings } = await import("@/lib/storage/nodeEmbeddings");
    (getAllEmbeddings as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    const insight = await createInsight({
      title: "Position sizing discipline",
      content: "Scale down as conviction falls.",
      source: "MANUAL",
      status: "DRAFT",
    });

    const { retrieveRelevantMemory } = await import("@/lib/memory");
    const mem = await retrieveRelevantMemory({
      latestUserMessage: "position sizing discipline",
    });
    expect(mem.insights.map((i) => i.id)).toContain(insight.id);
  });

  it("includes a vector-similar principle that has NO keyword overlap with the query", async () => {
    const { getEmbeddingProvider } = await import("@/lib/ai/embeddings/index");
    const { getAllEmbeddings } = await import("@/lib/storage/nodeEmbeddings");

    // Query vector: [1, 0, 0]
    (
      getEmbeddingProvider as ReturnType<typeof vi.fn>
    )().embed.mockResolvedValue(new Float32Array([1, 0, 0]));

    const insight = await createInsight({
      title: "Chasing breakouts burns capital",
      content: "Momentum entries near highs repeatedly stopped me out.",
      source: "MANUAL",
      status: "GROWING",
    });
    const principle = await createPrinciple({
      title: "Xyloxylo zzzzyyyy", // no keyword overlap at all
      content: "Completely unrelated words aardvark balloon",
      status: "CONFIRMED",
    });

    // Mock getAllEmbeddings: insight has sim=0.1, principle has sim=0.95
    (getAllEmbeddings as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        nodeType: "INSIGHT",
        nodeId: insight.id,
        vector: new Float32Array([0.1, 0, 0]),
      },
      {
        nodeType: "PRINCIPLE",
        nodeId: principle.id,
        vector: new Float32Array([0.95, 0, 0]),
      },
    ]);

    const { graphAugmentedKnowledge } = await import("@/lib/memory");
    const result = await graphAugmentedKnowledge({
      latestUserMessage: "chasing breakouts",
      limit: 3,
    });

    // The principle has no keyword overlap but high vector sim → should be included
    expect(result.principles.map((p) => p.id)).toContain(principle.id);
  });

  it("excludes a deprecated node even when it is vector-similar", async () => {
    const { getEmbeddingProvider } = await import("@/lib/ai/embeddings/index");
    const { getAllEmbeddings } = await import("@/lib/storage/nodeEmbeddings");
    (
      getEmbeddingProvider as ReturnType<typeof vi.fn>
    )().embed.mockResolvedValue(new Float32Array([1, 0, 0]));

    const deprecated = await createPrinciple({
      title: "Old principle",
      content: "Was true once.",
      status: "DEPRECATED",
    });

    (getAllEmbeddings as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        nodeType: "PRINCIPLE",
        nodeId: deprecated.id,
        vector: new Float32Array([1, 0, 0]),
      },
    ]);

    const { graphAugmentedKnowledge } = await import("@/lib/memory");
    const result = await graphAugmentedKnowledge({
      latestUserMessage: "some message",
    });
    expect(result.principles.map((p) => p.id)).not.toContain(deprecated.id);
  });
});
