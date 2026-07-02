import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, reviseInsight } from "@/lib/storage/insights";
import { getDashboard } from "@/lib/dashboard";

beforeEach(async () => {
  await prisma.investmentInsight.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("dashboard latestInsights", () => {
  it("excludes superseded (non-deprecated) insights from latestInsights", async () => {
    const v1 = await createInsight({
      title: "Older version insight",
      content: "x",
      source: "MANUAL",
      status: "GROWING",
    });
    const v2 = await reviseInsight(v1.id, {
      title: "Revised version insight",
      content: "y",
      source: "MANUAL",
      status: "GROWING",
    });

    const d = await getDashboard();
    const ids = d.latestInsights.map((i) => i.id);
    expect(ids).toContain(v2.id); // current version must appear
    expect(ids).not.toContain(v1.id); // superseded version must NOT appear
  });

  it("returns insights newest-first with the expected shape", async () => {
    await createInsight({
      title: "Older insight",
      content: "x",
      source: "MANUAL",
      status: "DRAFT",
    });
    // AD-22: the relatedSkillIds column was dropped. relatedSkillCount is now
    // computed from KnowledgeLink (INSIGHT→SKILL edges); with no such edges
    // created here, the count is 0.
    await createInsight({
      title: "Newer insight",
      content: "y",
      source: "CONVERSATION",
      status: "GROWING",
      confidence: 4,
    });
    const d = await getDashboard();
    expect(d.latestInsights[0].title).toBe("Newer insight");
    expect(d.latestInsights[0].relatedSkillCount).toBe(0);
    expect(d.latestInsights[0].source).toBe("CONVERSATION");
    expect(d.latestInsights[0].confidence).toBe(4);
  });
});
