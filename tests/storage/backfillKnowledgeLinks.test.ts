import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { backfillKnowledgeLinks } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("backfillKnowledgeLinks", () => {
  it("converts an insight's related arrays into RELATED_TO edges", async () => {
    const insight = await createInsight({
      title: "Discipline compounds returns",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
      relatedSkillIds: ["s1", "s2"],
      relatedConversationIds: ["c1"],
    });
    const created = await backfillKnowledgeLinks();
    expect(created).toBe(3); // 2 skills + 1 conversation

    const links = await prisma.knowledgeLink.findMany();
    expect(links).toHaveLength(3);
    expect(links.every((l) => l.relationType === "RELATED_TO")).toBe(true);
    expect(
      links.every(
        (l) => l.sourceType === "INSIGHT" && l.sourceId === insight.id,
      ),
    ).toBe(true);
    const targets = links.map((l) => `${l.targetType}:${l.targetId}`).sort();
    expect(targets).toEqual(["CONVERSATION:c1", "SKILL:s1", "SKILL:s2"]);
  });

  it("is idempotent — a second run creates no new edges", async () => {
    await createInsight({
      title: "T",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
      relatedSkillIds: ["s1"],
    });
    expect(await backfillKnowledgeLinks()).toBe(1);
    expect(await backfillKnowledgeLinks()).toBe(0);
    expect(await prisma.knowledgeLink.count()).toBe(1);
  });
});
