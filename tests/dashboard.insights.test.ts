import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { getDashboard } from "@/lib/dashboard";

beforeEach(async () => {
  await prisma.investmentInsight.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("dashboard latestInsights", () => {
  it("returns insights newest-first with the expected shape", async () => {
    await createInsight({
      title: "Older insight",
      content: "x",
      source: "MANUAL",
      status: "DRAFT",
    });
    await createInsight({
      title: "Newer insight",
      content: "y",
      source: "CONVERSATION",
      status: "GROWING",
      confidence: 4,
      relatedSkillIds: ["s1", "s2"],
    });
    const d = await getDashboard();
    expect(d.latestInsights[0].title).toBe("Newer insight");
    expect(d.latestInsights[0].relatedSkillCount).toBe(2);
    expect(d.latestInsights[0].source).toBe("CONVERSATION");
    expect(d.latestInsights[0].confidence).toBe(4);
  });
});
