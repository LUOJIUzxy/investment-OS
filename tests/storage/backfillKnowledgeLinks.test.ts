import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { backfillKnowledgeLinks } from "@/lib/storage/knowledgeLinks";

// These tests insert raw Prisma rows (bypassing createInsight/createPrinciple)
// so that no edges exist before backfill runs — simulating a pre-dual-write DB.

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("backfillKnowledgeLinks", () => {
  it("converts an insight's relation arrays into canonical edges (new mapping)", async () => {
    // Insert raw row — bypasses createInsight dual-write so no edges exist yet.
    const insight = await prisma.investmentInsight.create({
      data: {
        title: "Discipline compounds returns",
        content: "...",
        source: "MANUAL",
        status: "DRAFT",
        relatedSkillIds: '["s1","s2"]',
        relatedConversationIds: '["c1"]',
      },
    });

    const created = await backfillKnowledgeLinks();
    expect(created).toBe(3); // 2 RELATED_TO skill edges + 1 PRODUCED conversation edge

    const links = await prisma.knowledgeLink.findMany({
      orderBy: [{ relationType: "asc" }, { targetId: "asc" }],
    });
    expect(links).toHaveLength(3);

    // Conversation edge: CONVERSATION c1 PRODUCED INSIGHT insightId
    const convEdge = links.find((l) => l.relationType === "PRODUCED");
    expect(convEdge).toBeTruthy();
    expect(convEdge?.sourceType).toBe("CONVERSATION");
    expect(convEdge?.sourceId).toBe("c1");
    expect(convEdge?.targetType).toBe("INSIGHT");
    expect(convEdge?.targetId).toBe(insight.id);

    // Skill edges: INSIGHT insightId RELATED_TO SKILL s*
    const skillEdges = links.filter((l) => l.relationType === "RELATED_TO");
    expect(skillEdges).toHaveLength(2);
    expect(skillEdges.every((l) => l.sourceType === "INSIGHT")).toBe(true);
    expect(skillEdges.every((l) => l.sourceId === insight.id)).toBe(true);
    expect(skillEdges.every((l) => l.targetType === "SKILL")).toBe(true);
    expect(skillEdges.map((l) => l.targetId).sort()).toEqual(["s1", "s2"]);
  });

  it("converts principle relatedInsightIds into INSIGHT SUPPORTS PRINCIPLE edges", async () => {
    const principle = await prisma.investmentPrinciple.create({
      data: {
        title: "Protect Compounding",
        content: "...",
        status: "CONFIRMED",
        relatedInsightIds: '["i1","i2"]',
      },
    });

    const created = await backfillKnowledgeLinks();
    expect(created).toBe(2);

    const links = await prisma.knowledgeLink.findMany({
      orderBy: { sourceId: "asc" },
    });
    expect(links).toHaveLength(2);
    expect(links.every((l) => l.relationType === "SUPPORTS")).toBe(true);
    expect(links.every((l) => l.targetType === "PRINCIPLE")).toBe(true);
    expect(links.every((l) => l.targetId === principle.id)).toBe(true);
    expect(links.map((l) => l.sourceId).sort()).toEqual(["i1", "i2"]);
  });

  it("converts principle relatedSkillIds into SKILL IMPLEMENTS PRINCIPLE edges", async () => {
    const principle = await prisma.investmentPrinciple.create({
      data: {
        title: "Skill Principle",
        content: "...",
        status: "DRAFT",
        relatedSkillIds: '["skill-a"]',
      },
    });

    const created = await backfillKnowledgeLinks();
    expect(created).toBe(1);

    const link = await prisma.knowledgeLink.findFirst();
    expect(link?.relationType).toBe("IMPLEMENTS");
    expect(link?.sourceType).toBe("SKILL");
    expect(link?.sourceId).toBe("skill-a");
    expect(link?.targetType).toBe("PRINCIPLE");
    expect(link?.targetId).toBe(principle.id);
  });

  it("is idempotent — a second run creates no new edges", async () => {
    await prisma.investmentInsight.create({
      data: {
        title: "T",
        content: "...",
        source: "MANUAL",
        status: "DRAFT",
        relatedSkillIds: '["s1"]',
      },
    });
    expect(await backfillKnowledgeLinks()).toBe(1);
    expect(await backfillKnowledgeLinks()).toBe(0);
    expect(await prisma.knowledgeLink.count()).toBe(1);
  });
});
