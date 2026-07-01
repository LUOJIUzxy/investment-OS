import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { createPrinciple } from "@/lib/storage/principles";
import { createLink } from "@/lib/storage/knowledgeLinks";
import { retrieveRelevantMemory } from "@/lib/memory";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("graph-augmented retrieveRelevantMemory", () => {
  it("surfaces a graph-connected principle that does NOT keyword-match the message", async () => {
    // Insight keyword-matches; principle does NOT — but is linked SUPPORTS from the insight.
    const insight = await createInsight({
      title: "Chasing breakouts burns capital",
      content: "Momentum entries near highs repeatedly stopped me out.",
      source: "MANUAL",
      status: "GROWING",
    });
    const principle = await createPrinciple({
      title: "Protect the compounding process",
      content: "Avoid irreversible interruptions.",
      status: "CONFIRMED",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insight.id,
      targetType: "PRINCIPLE",
      targetId: principle.id,
      relationType: "SUPPORTS",
    });

    const mem = await retrieveRelevantMemory({
      latestUserMessage: "I keep chasing breakouts",
    });
    expect(mem.insights.map((i) => i.id)).toContain(insight.id); // keyword seed
    // graph-surfaced: the principle appears even though the message has no overlap with it
    expect(mem.principles.map((p) => p.id)).toContain(principle.id);
  });

  it("excludes a DEPRECATED graph-connected node", async () => {
    const insight = await createInsight({
      title: "Chasing breakouts burns capital",
      content: "...",
      source: "MANUAL",
      status: "GROWING",
    });
    const principle = await createPrinciple({
      title: "An outdated principle",
      content: "...",
      status: "DEPRECATED", // deprecated
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insight.id,
      targetType: "PRINCIPLE",
      targetId: principle.id,
      relationType: "SUPPORTS",
    });
    const mem = await retrieveRelevantMemory({
      latestUserMessage: "chasing breakouts",
    });
    expect(mem.principles.map((p) => p.id)).not.toContain(principle.id);
  });

  it("falls back to keyword-only when the graph is empty", async () => {
    await createInsight({
      title: "Position sizing discipline",
      content: "Scale down as conviction falls to bound regret.",
      source: "MANUAL",
      status: "DRAFT",
    });
    const mem = await retrieveRelevantMemory({
      latestUserMessage: "position sizing conviction",
    });
    expect(mem.insights.length).toBeGreaterThan(0); // keyword seed still works with no edges
  });
});
