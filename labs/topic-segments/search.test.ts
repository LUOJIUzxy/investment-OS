// @vitest-environment node
import { describe, it, expect } from "vitest";
import { segmentBySimilarity, type Segment, type Turn } from "./segment";
import { searchSnippets, searchSegments, searchConversations, compare, boundaryScore } from "./search";
import { CONVERSATIONS, TOPIC_STARTS, QUESTIONS } from "./fixtures/conversations";

/** Segments cut exactly where the hand-marked topic changes are. */
function trueSegments(turns: Turn[], starts: string[]): Segment[] {
  const users = turns.filter((t) => t.role === "user");
  // A similarity of 0 before each marked start and 1 everywhere else.
  const sims = users.slice(1).map((u) => (starts.includes(u.id) ? 0 : 1));
  return segmentBySimilarity(turns, sims, { budgetTokens: Infinity });
}
const segmented = CONVERSATIONS.map((c) => ({ ...c, segments: trueSegments(c.turns, TOPIC_STARTS[c.id]) }));

describe("searchSnippets (what the coach's search tool returns today)", () => {
  it("returns the text around each match, one message at a time", () => {
    const { total, texts } = searchSnippets(CONVERSATIONS, "landlord");

    expect(total).toBe(1);
    expect(texts).toEqual([
      "Different thing: my landlord is raising rent by 12% and I'm wondering if I should buy an apartment instead.",
    ]);
  });

  it("cuts a long message to 120 characters either side of the match", () => {
    const long = [{ id: "L", title: "Long", turns: [{ id: "m", role: "user" as const, content: `${"a".repeat(300)} needle ${"b".repeat(300)}` }] }];

    const { texts } = searchSnippets(long, "needle");

    expect(texts[0]).toBe(`…${"a".repeat(119)} needle ${"b".repeat(119)}…`);
  });

  it("returns at most eight and reports how many matched", () => {
    const { total, texts } = searchSnippets(CONVERSATIONS, "the");

    expect(total).toBeGreaterThan(8);
    expect(texts).toHaveLength(8);
  });
});

describe("searchSegments", () => {
  it("returns the whole exchange a match belongs to", () => {
    const { total, texts } = searchSegments(segmented, "landlord");

    expect(total).toBe(1);
    expect(texts[0].split("\n")).toHaveLength(6);
    expect(texts[0]).toContain("user: Different thing: my landlord is raising rent");
    expect(texts[0]).toContain("I'll renew the lease for one more year");
    expect(texts[0]).not.toContain("trim a third");
  });

  it("returns a segment once however many of its messages match", () => {
    const { total, texts } = searchSegments(segmented, "ARKK");

    expect(total).toBe(1);
    expect(texts).toHaveLength(1);
  });

  it("returns matching segments from different conversations, capped at three", () => {
    expect(searchSegments(segmented, "NVDA").texts).toHaveLength(2);
    expect(searchSegments(segmented, "the").texts).toHaveLength(3);
    expect(searchSegments(segmented, "the").total).toBe(8);
  });
});

describe("searchConversations", () => {
  it("returns every conversation with a match, in full", () => {
    const { texts } = searchConversations(CONVERSATIONS, "treasury");

    expect(texts).toHaveLength(1);
    expect(texts[0].split("\n")).toHaveLength(18);
  });
});

describe("boundaryScore", () => {
  it("counts the cuts that are on a marked topic change, and the changes that got a cut", () => {
    const a = CONVERSATIONS[0];
    const segments = trueSegments(a.turns, ["A-u5", "A-u9"]);

    expect(boundaryScore(segments, TOPIC_STARTS.A)).toEqual({
      cuts: ["A-u5", "A-u9"],
      correct: 1,
      precision: 0.5,
      recall: 0.5,
    });
  });

  it("scores a conversation with no cuts and no changes as perfect", () => {
    expect(boundaryScore(trueSegments(CONVERSATIONS[0].turns, []), [])).toMatchObject({ precision: 1, recall: 1 });
  });
});

describe("compare, with segments cut at the hand-marked topic changes", () => {
  const table = compare(segmented, QUESTIONS);

  it("counts the questions each kind of search result can answer", () => {
    expect(table.map((row) => [row.method, row.answerable, row.questions])).toEqual([
      ["message snippets", 3, 10],
      ["topic segments", 9, 10],
      ["whole conversations", 10, 10],
    ]);
  });

  it("says which questions each one misses", () => {
    const missed = Object.fromEntries(table.map((row) => [row.method, row.missed]));

    expect(missed["message snippets"]).toHaveLength(7);
    // The ladder was changed later, in a part of the conversation that does
    // not use the word searched for. Only the whole conversation has it.
    expect(missed["topic segments"]).toEqual(["How long is my treasury ladder?"]);
    expect(missed["whole conversations"]).toEqual([]);
  });

  it("measures how much text each one puts in front of the model", () => {
    const tokens = Object.fromEntries(table.map((row) => [row.method, row.averageTokens]));

    expect(tokens["message snippets"]).toBeLessThan(tokens["topic segments"]);
    expect(tokens["topic segments"]).toBeLessThan(tokens["whole conversations"]);
  });
});
