// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  cosine,
  userTurnSimilarities,
  chooseThreshold,
  segmentBySimilarity,
  segmentConversation,
  renderSegment,
  turnTexts,
  type Turn,
} from "./segment";

/** u1 a1 u2 a2 ... : `n` user turns, each followed by one reply. */
function dialogue(n: number, userText = (i: number) => `question ${i}`): Turn[] {
  const turns: Turn[] = [];
  for (let i = 1; i <= n; i++) {
    turns.push({ id: `u${i}`, role: "user", content: userText(i) });
    turns.push({ id: `a${i}`, role: "assistant", content: `reply ${i}` });
  }
  return turns;
}
const ids = (segments: { turns: Turn[] }[]) => segments.map((s) => s.turns.map((t) => t.id).join(" "));

describe("cosine", () => {
  it("is 1 for the same direction, 0 for unrelated, and 0 when a vector is empty", () => {
    expect(cosine([1, 2], [2, 4])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBe(0);
    expect(cosine([0, 0], [1, 1])).toBe(0);
  });
});

describe("userTurnSimilarities", () => {
  it("compares each user turn with the next user turn, ignoring replies", async () => {
    const turns = dialogue(3);
    const vectors: Record<string, number[]> = {
      "question 1": [1, 0],
      "question 2": [1, 0],
      "question 3": [0, 1],
    };
    const embedded: string[] = [];

    const sims = await userTurnSimilarities(turns, async (texts) => {
      embedded.push(...texts);
      return texts.map((t) => vectors[t]);
    });

    expect(embedded).toEqual(["question 1", "question 2", "question 3"]);
    expect(sims[0]).toBeCloseTo(1);
    expect(sims[1]).toBe(0);
  });

  it("returns nothing for fewer than two user turns, without embedding", async () => {
    let called = false;
    const embed = async (texts: string[]) => {
      called = true;
      return texts.map(() => [1]);
    };

    expect(await userTurnSimilarities(dialogue(1), embed)).toEqual([]);
    expect(called).toBe(false);
  });
});

describe("turnTexts", () => {
  const turns: Turn[] = [
    { id: "hello", role: "assistant", content: "How can I help?" },
    ...dialogue(2),
  ];

  it("is the user turn alone by default, as in the paper", () => {
    expect(turnTexts(turns)).toEqual(["question 1", "question 2"]);
  });

  it("can take each user turn with the reply before it and the reply after it", () => {
    expect(turnTexts(turns, "exchange")).toEqual([
      "How can I help?\nquestion 1\nreply 1",
      "reply 1\nquestion 2\nreply 2",
    ]);
  });

  it("leaves out a neighbour that is missing or is another user turn", () => {
    const uneven: Turn[] = [
      { id: "u1", role: "user", content: "one" },
      { id: "u2", role: "user", content: "two" },
    ];

    expect(turnTexts(uneven, "exchange")).toEqual(["one", "two"]);
  });

  it("is what gets embedded", async () => {
    const embedded: string[] = [];
    await userTurnSimilarities(
      dialogue(2),
      async (texts) => {
        embedded.push(...texts);
        return texts.map(() => [1]);
      },
      "exchange",
    );

    expect(embedded).toEqual(["question 1\nreply 1", "reply 1\nquestion 2\nreply 2"]);
  });
});

describe("chooseThreshold", () => {
  it("takes the lowest value on the grid that puts at least one gap below it", () => {
    expect(chooseThreshold([0.8, 0.12, 0.6])).toBe(0.2);
    expect(chooseThreshold([0.8, 0.33, 0.6])).toBe(0.35);
    expect(chooseThreshold([0.8, 0.33, 0.21])).toBe(0.25);
  });

  it("finds no threshold when every gap is at or above the top of the grid", () => {
    expect(chooseThreshold([0.5, 0.9])).toBeNull();
    expect(chooseThreshold([])).toBeNull();
  });
});

describe("segmentBySimilarity", () => {
  it("keeps a conversation whose turns all stay close as one segment", () => {
    const segments = segmentBySimilarity(dialogue(3), [0.8, 0.7]);

    expect(ids(segments)).toEqual(["u1 a1 u2 a2 u3 a3"]);
    expect(segments[0]).toMatchObject({ start: 0, end: 5 });
  });

  it("cuts before the user turn where similarity drops, and keeps each reply with its question", () => {
    const segments = segmentBySimilarity(dialogue(4), [0.8, 0.1, 0.7]);

    expect(ids(segments)).toEqual(["u1 a1 u2 a2", "u3 a3 u4 a4"]);
    expect(segments.map((s) => [s.start, s.end])).toEqual([
      [0, 3],
      [4, 7],
    ]);
  });

  it("cuts only at the sharpest drops: a milder dip in the same window is left alone", () => {
    // 0.1 picks the 0.20 threshold, and 0.3 is not below it.
    const segments = segmentBySimilarity(dialogue(4), [0.3, 0.1, 0.8]);

    expect(ids(segments)).toEqual(["u1 a1 u2 a2", "u3 a3 u4 a4"]);
  });

  it("puts anything said before the first user turn into the first segment", () => {
    const turns: Turn[] = [{ id: "hello", role: "assistant", content: "How can I help?" }, ...dialogue(2)];

    expect(ids(segmentBySimilarity(turns, [0.1]))).toEqual(["hello u1 a1", "u2 a2"]);
  });

  it("returns one segment for a single user turn and none for an empty conversation", () => {
    expect(ids(segmentBySimilarity(dialogue(1), []))).toEqual(["u1 a1"]);
    expect(segmentBySimilarity([], [])).toEqual([]);
  });

  it("rejects a similarity list that does not fit the user turns", () => {
    expect(() => segmentBySimilarity(dialogue(3), [0.5])).toThrow(
      "Expected 2 similarities for 3 user turns, got 1",
    );
  });
});

describe("segmentBySimilarity, working through a long conversation in windows", () => {
  // Each user turn is 40 characters, about 10 tokens. With a 25-token budget a
  // window closes on every third user turn.
  const long = (n: number) => dialogue(n, (i) => `${i}`.padEnd(40, "x"));

  it("chooses the threshold again in each window, so a mild dip is cut where it is the sharpest one around", () => {
    // Window 1 (turns 1-3): gaps 0.8, 0.1 -> cut before turn 3.
    // Turn 3 carries over. Window 2 (turns 3-5): gaps 0.8, 0.4 -> cut before turn 5.
    const sims = [0.8, 0.1, 0.8, 0.4, 0.8];

    const windowed = segmentBySimilarity(long(6), sims, { budgetTokens: 25 });
    const whole = segmentBySimilarity(long(6), sims, { budgetTokens: Infinity });

    expect(ids(windowed)).toEqual(["u1 a1 u2 a2", "u3 a3 u4 a4", "u5 a5 u6 a6"]);
    expect(ids(whole)).toEqual(["u1 a1 u2 a2", "u3 a3 u4 a4 u5 a5 u6 a6"]);
  });

  it("lets a topic run on past the budget when nothing in the window looks like a change", () => {
    const sims = [0.9, 0.8, 0.9, 0.8, 0.1];

    expect(ids(segmentBySimilarity(long(6), sims, { budgetTokens: 25 }))).toEqual([
      "u1 a1 u2 a2 u3 a3 u4 a4 u5 a5",
      "u6 a6",
    ]);
  });
});

describe("segmentConversation", () => {
  it("embeds the user turns and segments in one step", async () => {
    const turns = dialogue(4, (i) => (i <= 2 ? "nvda earnings" : "rent budget"));
    const embed = async (texts: string[]) => texts.map((t) => (t === "nvda earnings" ? [1, 0] : [0, 1]));

    expect(ids(await segmentConversation(turns, embed))).toEqual(["u1 a1 u2 a2", "u3 a3 u4 a4"]);
  });
});

describe("renderSegment", () => {
  it("labels each line with who said it", () => {
    const [segment] = segmentBySimilarity(dialogue(1), []);

    expect(renderSegment(segment)).toBe("user: question 1\ncoach: reply 1");
  });
});
