// @vitest-environment node
/**
 * Segmentation of the fixture conversations using similarities recorded from
 * the real embedding model (all-MiniLM-L6-v2; see record.ts). These tests pin
 * what was measured. They are not a statement of what should happen: several
 * of them record the paper's rule doing badly on this kind of conversation.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { segmentBySimilarity, type Unit } from "./segment";
import { boundaryScore, compare } from "./search";
import { CONVERSATIONS, TOPIC_STARTS, QUESTIONS } from "./fixtures/conversations";

const { model, similarities } = JSON.parse(
  readFileSync(path.resolve("labs/topic-segments/fixtures/similarities.json"), "utf8"),
) as { model: string; similarities: Record<Unit, Record<string, number[]>> };

function run(unit: Unit, budgetTokens?: number) {
  const segmented = CONVERSATIONS.map((c) => ({
    ...c,
    segments: segmentBySimilarity(c.turns, similarities[unit][c.id], { budgetTokens }),
  }));
  const scores = segmented.map((c) => boundaryScore(c.segments, TOPIC_STARTS[c.id]));
  const cuts = scores.flatMap((s) => s.cuts);
  const correct = scores.reduce((n, s) => n + s.correct, 0);
  const [, segments] = compare(segmented, QUESTIONS);
  return { cuts, correct, segments };
}

describe("with real similarities", () => {
  it("was recorded from the model the app uses", () => {
    expect(model).toBe("Xenova/all-MiniLM-L6-v2");
  });

  it("the paper's rule (user turns alone) cuts ten times for five topic changes and gets four right", () => {
    const { cuts, correct } = run("user");

    expect(cuts).toEqual(["A-u5", "A-u8", "B-u3", "B-u5", "B-u6", "B-u7", "B-u8", "C-u2", "C-u5", "C-u8"]);
    expect(correct).toBe(4);
  });

  it("its segments answer six of ten questions, because the over-cut ones split a question from its answer", () => {
    const { segments } = run("user");

    expect(segments).toMatchObject({ answerable: 6, averageTokens: 117 });
    expect(segments.missed).toEqual([
      "What rule did I make after the FOMO buy?",
      "Did I plan to buy back after the wash-sale warning?",
      "How long is my treasury ladder?",
      "What did I decide to ask the startup for?",
    ]);
  });

  it("embedding each user turn with the replies around it cuts four times, all on a topic change", () => {
    const { cuts, correct } = run("exchange");

    expect(cuts).toEqual(["A-u5", "A-u8", "B-u6", "C-u8"]);
    expect(correct).toBe(4);
  });

  it("its segments answer nine of ten, the same nine as segments cut by hand", () => {
    const { segments } = run("exchange");

    expect(segments).toMatchObject({ answerable: 9, averageTokens: 187 });
    expect(segments.missed).toEqual(["How long is my treasury ladder?"]);
  });

  it("with a smaller window it also finds the fifth change, which a whole-conversation threshold passes over", () => {
    const { cuts, correct, segments } = run("exchange", 120);

    expect(cuts).toEqual(["A-u5", "A-u8", "B-u6", "C-u4", "C-u8"]);
    expect(correct).toBe(5);
    expect(segments).toMatchObject({ answerable: 9, averageTokens: 150 });
  });

  it("the window size makes no difference to the paper's rule here", () => {
    expect(run("user", 120).cuts).toEqual(run("user").cuts);
  });

  it("message snippets answer three of ten at 26 tokens, and whole conversations ten of ten at 376", () => {
    const segmented = CONVERSATIONS.map((c) => ({ ...c, segments: [] }));
    const [snippets, , whole] = compare(segmented, QUESTIONS);

    expect(snippets).toMatchObject({ answerable: 3, averageTokens: 26 });
    expect(whole).toMatchObject({ answerable: 10, averageTokens: 376 });
  });
});
