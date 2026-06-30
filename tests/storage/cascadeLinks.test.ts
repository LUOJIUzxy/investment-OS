import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, deleteInsight } from "@/lib/storage/insights";
import { createLink } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("deleteInsight cascades KnowledgeLink edges", () => {
  it("removes edges where the insight is source or target", async () => {
    const insight = await createInsight({
      title: "T",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insight.id,
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "INSIGHT",
      targetId: insight.id,
      relationType: "PRODUCED",
    });
    expect(await prisma.knowledgeLink.count()).toBe(2);

    await deleteInsight(insight.id);

    expect(await prisma.investmentInsight.count()).toBe(0);
    expect(await prisma.knowledgeLink.count()).toBe(0); // both edges gone
  });
});
