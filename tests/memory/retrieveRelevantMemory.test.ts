import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { retrieveRelevantMemory } from "@/lib/memory";

beforeEach(async () => {
  await prisma.investmentInsight.deleteMany();
  await prisma.mistakePattern.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("retrieveRelevantMemory", () => {
  it("surfaces keyword-matching insights and excludes unrelated ones", async () => {
    await createInsight({
      title: "Protect the compounding process",
      content:
        "A speculative bet can interrupt compounding and reset the game.",
      source: "CONVERSATION",
      status: "GROWING",
    });
    await createInsight({
      title: "Cash buffer for drawdowns",
      content: "Keep dry powder so forced selling never happens.",
      source: "MANUAL",
      status: "DRAFT",
    });

    const mem = await retrieveRelevantMemory({
      latestUserMessage:
        "I feel tempted to make a speculative bet that could interrupt my compounding",
    });

    const titles = mem.insights.map((i) => i.title);
    expect(titles).toContain("Protect the compounding process");
    expect(titles).not.toContain("Cash buffer for drawdowns");
    expect(mem.principles).toEqual([]);
  });

  it("surfaces mistake patterns by keyword", async () => {
    await prisma.mistakePattern.create({
      data: {
        key: "fomo",
        name: "FOMO chasing",
        description: "Buying because everyone is making money.",
      },
    });
    const mem = await retrieveRelevantMemory({
      latestUserMessage:
        "Everyone is making money on this meme coin and I have FOMO",
    });
    expect(mem.mistakePatterns.map((p) => p.key)).toContain("fomo");
  });

  it("returns empty arrays when nothing matches", async () => {
    const mem = await retrieveRelevantMemory({
      latestUserMessage: "zzz unrelated text",
    });
    expect(mem.insights).toEqual([]);
    expect(mem.mistakePatterns).toEqual([]);
    expect(mem.conversations).toEqual([]);
  });
});
