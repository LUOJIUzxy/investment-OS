import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, deleteInsight } from "@/lib/storage/insights";
import {
  createConversation,
  deleteConversation,
} from "@/lib/storage/conversations";
import { createLink } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.conversation.deleteMany();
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

describe("deleteConversation cascades KnowledgeLink edges", () => {
  it("removes edges where the conversation is source or target", async () => {
    const convo = await createConversation({ title: "Test convo" });
    // Manually create an edge from this conversation to an insight
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: convo.id,
      targetType: "INSIGHT",
      targetId: "i-test",
      relationType: "PRODUCED",
    });
    expect(await prisma.knowledgeLink.count()).toBe(1);

    await deleteConversation(convo.id);

    expect(await prisma.conversation.count()).toBe(0);
    expect(await prisma.knowledgeLink.count()).toBe(0); // edge gone with the conversation
  });
});
