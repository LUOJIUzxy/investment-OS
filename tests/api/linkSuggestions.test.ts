import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { createPrinciple } from "@/lib/storage/principles";
import { upsertEmbedding } from "@/lib/storage/nodeEmbeddings";

beforeEach(async () => {
  await prisma.nodeEmbedding.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(() => prisma.$disconnect());

describe("suggestLinksForNode", () => {
  it("returns similar nodes above threshold", async () => {
    const insight = await createInsight({
      title: "Buy on Dip",
      content: "Accumulate on pullbacks near support.",
      source: "MANUAL",
      status: "DRAFT",
    });
    const principle = await createPrinciple({
      title: "Buy value on weakness",
      content: "Patience rewards the disciplined buyer.",
      status: "CONFIRMED",
    });

    // Embed insight and principle with known vectors
    await upsertEmbedding(
      "INSIGHT",
      insight.id,
      new Float32Array([1, 0, 0]),
      "h1",
      "m",
      3,
    );
    await upsertEmbedding(
      "PRINCIPLE",
      principle.id,
      new Float32Array([0.98, 0.1, 0]),
      "h2",
      "m",
      3,
    );

    const { suggestLinksForNode } =
      await import("@/lib/embeddings/suggestLinks");
    const suggestions = await suggestLinksForNode("INSIGHT", insight.id, {
      threshold: 0.9,
    });
    const ids = suggestions.map((s) => s.nodeId);
    expect(ids).toContain(principle.id);
    expect(ids).not.toContain(insight.id); // excludes self
  });

  it("returns empty when the source node has no embedding", async () => {
    const { suggestLinksForNode } =
      await import("@/lib/embeddings/suggestLinks");
    const result = await suggestLinksForNode("INSIGHT", "non-existent-id");
    expect(result).toEqual([]);
  });

  it("returns empty when no other node exceeds threshold", async () => {
    const insight = await createInsight({
      title: "Hedging with options",
      content: "Tail-risk protection.",
      source: "MANUAL",
      status: "DRAFT",
    });
    await upsertEmbedding(
      "INSIGHT",
      insight.id,
      new Float32Array([1, 0, 0]),
      "h",
      "m",
      3,
    );
    // Only other embedding is nearly orthogonal
    await upsertEmbedding(
      "PRINCIPLE",
      "unrelated",
      new Float32Array([0, 1, 0]),
      "h2",
      "m",
      3,
    );

    const { suggestLinksForNode } =
      await import("@/lib/embeddings/suggestLinks");
    const results = await suggestLinksForNode("INSIGHT", insight.id, {
      threshold: 0.9,
    });
    expect(results).toHaveLength(0);
  });
});

describe("GET /api/link-suggestions", () => {
  it("returns 400 when type or id is missing", async () => {
    const { GET } = await import("@/app/api/link-suggestions/route");
    const res = await GET(
      new Request("http://localhost/api/link-suggestions?type=INSIGHT"),
    );
    expect(res.status).toBe(400);
  });

  it("returns suggestions with labels", async () => {
    const insight = await createInsight({
      title: "Protect Capital First",
      content: "Limit loss before seeking gain.",
      source: "MANUAL",
      status: "DRAFT",
    });
    const principle = await createPrinciple({
      title: "Capital Protection Principle",
      content: "Never risk what you cannot afford to lose.",
      status: "CONFIRMED",
    });

    await upsertEmbedding(
      "INSIGHT",
      insight.id,
      new Float32Array([1, 0, 0]),
      "h",
      "m",
      3,
    );
    await upsertEmbedding(
      "PRINCIPLE",
      principle.id,
      new Float32Array([0.99, 0, 0]),
      "h2",
      "m",
      3,
    );

    const { GET } = await import("@/app/api/link-suggestions/route");
    const res = await GET(
      new Request(
        `http://localhost/api/link-suggestions?type=INSIGHT&id=${insight.id}`,
      ),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Array.isArray(body)).toBe(true);
    const match = body.find(
      (s: { nodeId: string }) => s.nodeId === principle.id,
    );
    expect(match).toBeDefined();
    expect(match.label).toBe("Capital Protection Principle");
    expect(typeof match.similarity).toBe("number");
  });
});
