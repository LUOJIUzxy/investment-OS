import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { backfillKnowledgeLinks } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentSkill.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("backfill Skill.relatedCaseIds", () => {
  it("converts a skill's related case ids into SKILL RELATED_TO ACTION edges", async () => {
    // AD-22: createSkill no longer writes relatedCaseIds; seed via prisma directly
    // to simulate pre-migration rows that the backfill needs to handle.
    const skill = await prisma.investmentSkill.create({
      data: {
        name: "Wait for confirmation",
        market: "US_STOCKS",
        strategyType: "LONG_TERM_VALUE",
        relatedCaseIds: '["act-1","act-2"]',
      },
    });
    const created = await backfillKnowledgeLinks();
    expect(created).toBeGreaterThanOrEqual(2);
    const links = await prisma.knowledgeLink.findMany({
      where: { sourceType: "SKILL", sourceId: skill.id },
    });
    expect(links).toHaveLength(2);
    expect(
      links.every(
        (l) => l.relationType === "RELATED_TO" && l.targetType === "ACTION",
      ),
    ).toBe(true);
    expect(links.map((l) => l.targetId).sort()).toEqual(["act-1", "act-2"]);
  });

  it("is idempotent — a second run adds none", async () => {
    await prisma.investmentSkill.create({
      data: {
        name: "S",
        market: "US_STOCKS",
        strategyType: "LONG_TERM_VALUE",
        relatedCaseIds: '["act-1"]',
      },
    });
    await backfillKnowledgeLinks();
    expect(await backfillKnowledgeLinks()).toBe(0);
  });
});
