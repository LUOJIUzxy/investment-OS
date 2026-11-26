import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { searchMessages } from "@/lib/storage/conversations";

beforeEach(async () => {
  await prisma.conversationMessage.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function conversation(title: string) {
  return prisma.conversation.create({ data: { title } });
}

/** Insert a message with an explicit timestamp so ordering is not left to the clock. */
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

describe("searchMessages", () => {
  it("finds a message by case-insensitive pattern and says where it came from", async () => {
    const c = await conversation("Meme coin regret");
    const m = await message(
      c.id,
      "USER",
      "I bought DOGE because of FOMO",
      "2026-07-01",
    );
    await message(c.id, "ASSISTANT", "What did you feel first?", "2026-07-01");

    const result = await searchMessages("fomo");

    expect(result.total).toBe(1);
    expect(result.matches).toEqual([
      {
        id: m.id,
        conversationId: c.id,
        conversationTitle: "Meme coin regret",
        role: "USER",
        createdAt: new Date("2026-07-01T12:00:00Z"),
        snippet: "I bought DOGE because of FOMO",
      },
    ]);
  });

  it("treats the pattern as a regular expression", async () => {
    const c = await conversation("Semis");
    await message(c.id, "USER", "Trimmed Nvidia too early", "2026-07-01");
    await message(c.id, "USER", "Added to NVDA on the dip", "2026-07-02");
    await message(c.id, "USER", "Held TSMC through earnings", "2026-07-03");

    const result = await searchMessages("nvda|nvidia");

    expect(result.matches.map((m) => m.snippet)).toEqual([
      "Added to NVDA on the dip",
      "Trimmed Nvidia too early",
    ]);
  });

  it("falls back to literal text when the pattern is not a valid regular expression", async () => {
    const c = await conversation("Notes");
    await message(c.id, "USER", "price went up (again", "2026-07-01");

    const result = await searchMessages("(again");

    expect(result.matches.map((m) => m.snippet)).toEqual([
      "price went up (again",
    ]);
  });

  it("returns the newest matches first, capped at the limit, and reports the full count", async () => {
    const c = await conversation("Journal");
    await message(c.id, "USER", "fomo one", "2026-07-01");
    await message(c.id, "USER", "fomo two", "2026-07-02");
    await message(c.id, "USER", "fomo three", "2026-07-03");

    const result = await searchMessages("fomo", { limit: 2 });

    expect(result.total).toBe(3);
    expect(result.matches.map((m) => m.snippet)).toEqual([
      "fomo three",
      "fomo two",
    ]);
  });

  it("skips excluded messages", async () => {
    const c = await conversation("Journal");
    const old = await message(c.id, "USER", "fomo last year", "2025-07-01");
    const visible = await message(c.id, "USER", "fomo today", "2026-07-01");

    const result = await searchMessages("fomo", { excludeIds: [visible.id] });

    expect(result.total).toBe(1);
    expect(result.matches.map((m) => m.id)).toEqual([old.id]);
  });

  it("cuts a long message down to the text around the match", async () => {
    const c = await conversation("Long paste");
    await message(
      c.id,
      "USER",
      `${"a".repeat(300)} NEEDLE ${"b".repeat(300)}`,
      "2026-07-01",
    );

    const result = await searchMessages("needle");

    expect(result.matches[0].snippet).toBe(
      `…${"a".repeat(119)} NEEDLE ${"b".repeat(119)}…`,
    );
  });

  it("returns nothing when no message matches", async () => {
    const c = await conversation("Journal");
    await message(c.id, "USER", "patience paid off", "2026-07-01");

    expect(await searchMessages("fomo")).toEqual({ total: 0, matches: [] });
  });
});
