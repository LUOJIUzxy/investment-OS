/**
 * AD-17 dual-write tests: verify that insight/principle write paths
 * populate KnowledgeLink edges at write time — no backfill required.
 */
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, updateInsight } from "@/lib/storage/insights";
import { createPrinciple } from "@/lib/storage/principles";
import { createLink, getRelatedKnowledge } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("createInsight dual-write", () => {
  it("creates CONVERSATION→INSIGHT PRODUCED edge at write time", async () => {
    const conversationId = "c-dual-write-1";
    const insight = await createInsight({
      title: "Dual-write test",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
      relatedConversationIds: [conversationId],
    });

    const link = await prisma.knowledgeLink.findFirst();
    expect(link).toBeTruthy();
    expect(link?.sourceType).toBe("CONVERSATION");
    expect(link?.sourceId).toBe(conversationId);
    expect(link?.targetType).toBe("INSIGHT");
    expect(link?.targetId).toBe(insight.id);
    expect(link?.relationType).toBe("PRODUCED");
  });

  it("getRelatedKnowledge returns conversation neighbor (direction 'in') without running backfill", async () => {
    const conversationId = "c-dual-write-2";
    const insight = await createInsight({
      title: "Related knowledge test",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
      relatedConversationIds: [conversationId],
    });

    // No backfill call — edges must already exist from createInsight.
    const related = await getRelatedKnowledge("INSIGHT", insight.id);
    expect(related).toHaveLength(1);
    // CONVERSATION→INSIGHT means insight is the target → direction "in"
    expect(related[0].direction).toBe("in");
    expect(related[0].node.type).toBe("CONVERSATION");
    expect(related[0].node.id).toBe(conversationId);
    expect(related[0].relationType).toBe("PRODUCED");
  });

  it("creates INSIGHT RELATED_TO SKILL edge for relatedSkillIds (dual-write path)", async () => {
    // NOTE: the INSIGHT→PRINCIPLE SUPPORTS edge is NOT exercisable from the
    // insight dual-write path — `relatedPrincipleIds` is a DB column but is not
    // in InsightInputT, so createInsight/updateInsight never receive it. That
    // canonical edge is covered from the principle side (createPrinciple, below)
    // and via the backfill test. Here we assert the RELATED_TO fallback mapping.
    const insight = await createInsight({
      title: "Supports principle test",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
      relatedSkillIds: ["skill-x"],
    });

    const link = await prisma.knowledgeLink.findFirst();
    expect(link?.sourceType).toBe("INSIGHT");
    expect(link?.sourceId).toBe(insight.id);
    expect(link?.targetType).toBe("SKILL");
    expect(link?.targetId).toBe("skill-x");
    expect(link?.relationType).toBe("RELATED_TO");
  });
});

describe("updateInsight dual-write", () => {
  it("is idempotent — updateInsight with same array creates no duplicate edges", async () => {
    const insight = await createInsight({
      title: "Idempotent insight",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
      relatedConversationIds: ["c-idem"],
    });

    // First create already wrote the edge. Update with the same array.
    await updateInsight(insight.id, { relatedConversationIds: ["c-idem"] });

    // Still exactly one edge — no duplicates.
    expect(await prisma.knowledgeLink.count()).toBe(1);
  });

  it("adds new edges when updateInsight introduces a new relation array", async () => {
    const insight = await createInsight({
      title: "Update adds edge",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
    });
    expect(await prisma.knowledgeLink.count()).toBe(0); // no arrays → no edges

    await updateInsight(insight.id, { relatedSkillIds: ["skill-new"] });
    expect(await prisma.knowledgeLink.count()).toBe(1);

    const link = await prisma.knowledgeLink.findFirst();
    expect(link?.sourceType).toBe("INSIGHT");
    expect(link?.sourceId).toBe(insight.id);
    expect(link?.targetType).toBe("SKILL");
    expect(link?.targetId).toBe("skill-new");
    expect(link?.relationType).toBe("RELATED_TO");
  });
});

describe("createPrinciple dual-write", () => {
  it("creates INSIGHT SUPPORTS PRINCIPLE edges for relatedInsightIds", async () => {
    const principle = await createPrinciple({
      title: "Protect Compounding",
      content: "...",
      status: "CONFIRMED",
      relatedInsightIds: ["i-a", "i-b"],
    });

    const links = await prisma.knowledgeLink.findMany({
      orderBy: { sourceId: "asc" },
    });
    expect(links).toHaveLength(2);
    expect(links.every((l) => l.relationType === "SUPPORTS")).toBe(true);
    expect(links.every((l) => l.targetType === "PRINCIPLE")).toBe(true);
    expect(links.every((l) => l.targetId === principle.id)).toBe(true);
    expect(links.map((l) => l.sourceId).sort()).toEqual(["i-a", "i-b"]);
  });

  it("creates SKILL IMPLEMENTS PRINCIPLE edges for relatedSkillIds", async () => {
    const principle = await createPrinciple({
      title: "Skill Principle",
      content: "...",
      status: "DRAFT",
      relatedSkillIds: ["skill-impl"],
    });

    const link = await prisma.knowledgeLink.findFirst();
    expect(link?.relationType).toBe("IMPLEMENTS");
    expect(link?.sourceType).toBe("SKILL");
    expect(link?.sourceId).toBe("skill-impl");
    expect(link?.targetType).toBe("PRINCIPLE");
    expect(link?.targetId).toBe(principle.id);
  });
});

describe("illegal edge rejection still enforced through dual-write path", () => {
  it("createLink rejects an illegal (source, relation, target) triple", async () => {
    // This goes through createLink directly, which is what syncLinks calls.
    // Confirms that the allow-list is not weakened by the dual-write addition.
    await expect(
      createLink({
        sourceType: "CONVERSATION",
        sourceId: "c1",
        targetType: "SKILL",
        targetId: "s1",
        relationType: "IMPLEMENTS", // not a legal triple
      }),
    ).rejects.toThrow(/not a legal/i);
  });
});
