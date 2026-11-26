import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { runSearchPastConversations } from "@/lib/ai/chatTools";

beforeEach(async () => {
  await prisma.conversationMessage.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function conversation(title: string | null) {
  return prisma.conversation.create({ data: { title } });
}

async function message(
  conversationId: string,
  role: string,
  content: string,
  day: string,
) {
  return prisma.conversationMessage.create({
    data: {
      conversationId,
      role,
      content,
      createdAt: new Date(`${day}T12:00:00Z`),
    },
  });
}

describe("runSearchPastConversations", () => {
  it("lists matches newest first with date, conversation and speaker", async () => {
    const a = await conversation("Meme coin regret");
    const b = await conversation("Semis");
    await message(a.id, "USER", "I bought DOGE because of FOMO", "2026-07-01");
    await message(b.id, "ASSISTANT", "FOMO showed up again here", "2026-07-02");

    const result = await runSearchPastConversations({ pattern: "fomo", expectation: "an earlier mention of fomo" }, {});

    expect(result).toEqual({
      isError: false,
      matches: 2,
      content: [
        '2 messages match "fomo" (newest first):',
        '[2026-07-02, "Semis", coach] FOMO showed up again here',
        '[2026-07-01, "Meme coin regret", user] I bought DOGE because of FOMO',
        "You expected: an earlier mention of fomo",
        "Check the lines above against that before you answer. If they do not show it, tell the user what you found instead.",
      ].join("\n"),
    });
  });

  it("marks matches from the conversation the coach is in", async () => {
    const c = await conversation("Meme coin regret");
    await message(c.id, "USER", "I bought DOGE because of FOMO", "2026-07-01");

    const result = await runSearchPastConversations(
      { pattern: "fomo", expectation: "an earlier mention of fomo" },
      { conversationId: c.id },
    );

    expect(result.content).toBe(
      [
        '1 message matches "fomo" (newest first):',
        "[2026-07-01, this conversation, user] I bought DOGE because of FOMO",
        "You expected: an earlier mention of fomo",
        "Check the lines above against that before you answer. If they do not show it, tell the user what you found instead.",
      ].join("\n"),
    );
  });

  it("names a conversation that has no title yet", async () => {
    const c = await conversation(null);
    await message(c.id, "ASSISTANT", "fomo again", "2026-07-01");

    const result = await runSearchPastConversations({ pattern: "fomo", expectation: "an earlier mention of fomo" }, {});

    expect(result.content).toContain(
      "[2026-07-01, untitled conversation, coach] fomo again",
    );
  });

  it("says how many matches were left out when the pattern is broad", async () => {
    const c = await conversation("Journal");
    for (let day = 1; day <= 10; day++) {
      const dd = String(day).padStart(2, "0");
      await message(c.id, "USER", `fomo day ${day}`, `2026-07-${dd}`);
    }

    const result = await runSearchPastConversations({ pattern: "fomo", expectation: "an earlier mention of fomo" }, {});
    const lines = result.content.split("\n");

    expect(lines[0]).toBe(
      '10 messages match "fomo"; showing the 8 newest. Use a narrower pattern to see the others.',
    );
    expect(lines).toHaveLength(11);
    expect(lines[1]).toBe('[2026-07-10, "Journal", user] fomo day 10');
    expect(lines[8]).toBe('[2026-07-03, "Journal", user] fomo day 3');
  });

  it("does not repeat messages the coach can already see", async () => {
    const c = await conversation("Journal");
    await message(c.id, "USER", "fomo last year", "2025-07-01");
    const visible = await message(c.id, "USER", "fomo today", "2026-07-01");

    const result = await runSearchPastConversations(
      { pattern: "fomo", expectation: "an earlier mention of fomo" },
      { excludeIds: [visible.id] },
    );

    expect(result.content).toBe(
      [
        '1 message matches "fomo" (newest first):',
        '[2025-07-01, "Journal", user] fomo last year',
        "You expected: an earlier mention of fomo",
        "Check the lines above against that before you answer. If they do not show it, tell the user what you found instead.",
      ].join("\n"),
    );
  });

  it("reports an empty result as a normal answer, not an error", async () => {
    const result = await runSearchPastConversations({ pattern: "fomo", expectation: "an earlier mention of fomo" }, {});

    expect(result).toEqual({
      isError: false,
      matches: 0,
      content: [
        'No messages match "fomo".',
        "You expected: an earlier mention of fomo",
        "That expectation is not confirmed. Do not answer as if it were.",
      ].join("\n"),
    });
  });

  it.each([
    ["no pattern", {}],
    ["an empty pattern", { pattern: "   " }],
    ["a non-string pattern", { pattern: 42 }],
    ["no input at all", null],
  ])("returns an error result for %s", async (_name, input) => {
    const result = await runSearchPastConversations(input, {});

    expect(result.isError).toBe(true);
    expect(result.content).toMatch(/pattern/);
  });

  it.each([
    ["missing", { pattern: "fomo" }],
    ["blank", { pattern: "fomo", expectation: "  " }],
  ])("returns an error result when the expectation is %s", async (_name, input) => {
    const c = await conversation("Journal");
    await message(c.id, "USER", "fomo today", "2026-07-01");

    const result = await runSearchPastConversations(input, {});

    expect(result).toEqual({
      isError: true,
      content:
        "`expectation` is required: say in one sentence what you expect this search to find, before you see the results.",
    });
  });

  it("refuses a pattern over 200 characters without searching", async () => {
    const c = await conversation("Journal");
    await message(c.id, "USER", "x".repeat(300), "2026-07-01");

    const result = await runSearchPastConversations(
      { pattern: "x".repeat(201), expectation: "many x" },
      {},
    );

    expect(result.isError).toBe(true);
    expect(result.content).toMatch(/200 characters/);
  });
});
