import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, getInsight } from "@/lib/storage/insights";

beforeEach(async () => {
  await prisma.investmentInsight.deleteMany();
  await prisma.mistakePattern.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("confidenceScore / confidenceReason persistence", () => {
  it("round-trips on InvestmentInsight via createInsight", async () => {
    const created = await createInsight({
      title: "Compounding requires process continuity",
      content: "One speculative decision can interrupt the whole process.",
      source: "CONVERSATION",
      status: "GROWING",
      confidenceScore: 76,
      confidenceReason: "Personally meaningful; not yet linked to past cases.",
    });
    const fetched = await getInsight(created.id);
    expect(fetched?.confidenceScore).toBe(76);
    expect(fetched?.confidenceReason).toMatch(/past cases/);
  });

  it("exists as nullable columns on MistakePattern", async () => {
    const p = await prisma.mistakePattern.create({
      data: {
        key: "fomo_meme",
        name: "FOMO into memes",
        confidenceScore: 40,
        confidenceReason: "Seen once so far.",
      },
    });
    expect(p.confidenceScore).toBe(40);
    expect(p.confidenceReason).toBe("Seen once so far.");
  });
});
