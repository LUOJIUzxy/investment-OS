import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createConversation,
  getConversation,
  listConversations,
  appendMessage,
  listMessages,
  deleteConversation,
} from "@/lib/storage/conversations";
import { createInsight } from "@/lib/storage/insights";

beforeEach(async () => {
  await prisma.conversationMessage.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("conversations storage", () => {
  it("new tables are reachable (connectivity)", async () => {
    expect(typeof (await prisma.conversation.count())).toBe("number");
    expect(typeof (await prisma.conversationMessage.count())).toBe("number");
    expect(typeof (await prisma.investmentInsight.count())).toBe("number");
  });

  it("creates a conversation and round-trips messages in order", async () => {
    const c = await createConversation({ tags: ["compounding"] });
    await appendMessage(c.id, { role: "USER", content: "First message" });
    await appendMessage(c.id, { role: "ASSISTANT", content: "A reply" });
    const msgs = await listMessages(c.id);
    expect(msgs.map((m) => m.role)).toEqual(["USER", "ASSISTANT"]);
    const got = await getConversation(c.id);
    expect(got?.tags.map((t) => t.name)).toEqual(["compounding"]);
  });

  it("derives the title from the first user message when unset (AD-12)", async () => {
    const c = await createConversation();
    expect(c.title).toBeNull();
    await appendMessage(c.id, {
      role: "USER",
      content: "Why compounding needs process continuity",
    });
    const got = await getConversation(c.id);
    expect(got?.title).toBe("Why compounding needs process continuity");
  });

  it("lists conversations most-recently-active first", async () => {
    const a = await createConversation();
    await appendMessage(a.id, { role: "USER", content: "older" });
    const b = await createConversation();
    await appendMessage(b.id, { role: "USER", content: "newer" });
    const list = await listConversations();
    expect(list[0].id).toBe(b.id);
  });

  it("deleting a conversation keeps distilled insights (AD-8)", async () => {
    const c = await createConversation();
    // AD-22: relation arrays no longer accepted by createInsight.
    const insight = await createInsight({
      title: "Protect the compounding process",
      content: "...",
      source: "CONVERSATION",
      status: "DRAFT",
    });
    await deleteConversation(c.id);
    expect(await getConversation(c.id)).toBeNull();
    expect(
      await prisma.investmentInsight.findUnique({ where: { id: insight.id } }),
    ).not.toBeNull();
  });
});
