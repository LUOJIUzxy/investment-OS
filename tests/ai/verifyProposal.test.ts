import { describe, it, expect } from "vitest";
import { verifyEvidence } from "@/lib/ai/verifyProposal";
import { DistillResultSchema } from "@/lib/ai/provider";
import { FallbackProvider } from "@/lib/ai/fallback";
import { buildDistillPrompt } from "@/lib/prompts/distill";

const messages = [
  {
    role: "USER",
    content:
      "I keep buying after a vertical move because I'm afraid of missing out.",
  },
  { role: "ASSISTANT", content: "What would waiting one day have cost you?" },
];

describe("verifyEvidence", () => {
  it.each([
    ["the investor's own words", "buying after a vertical move"],
    [
      "words that differ only in case, spacing and surrounding quote marks",
      '"Buying  after a VERTICAL move"',
    ],
    ["a curly apostrophe", "because I’m afraid of missing out"],
  ])("passes %s", (_name, evidence) => {
    expect(verifyEvidence(evidence, messages)).toEqual({
      verified: true,
      note: "Quote found in what the investor said.",
    });
  });

  it.each([
    ["no quote", undefined, "No supporting quote was given."],
    ["a blank quote", "   ", "No supporting quote was given."],
    [
      "a quote too short to mean anything",
      "I keep",
      "The supporting quote is too short to check.",
    ],
    [
      "the coach's words",
      "What would waiting one day have cost you?",
      "The quote is the coach's words, not the investor's.",
    ],
    [
      "an invented quote",
      "I always wait for a pullback before buying",
      "The quote does not appear in the conversation.",
    ],
  ])("fails %s", (_name, evidence, note) => {
    expect(verifyEvidence(evidence, messages)).toEqual({
      verified: false,
      note,
    });
  });
});

describe("evidence in the distillation contract", () => {
  const base = {
    conversationSummary: "s",
    insights: [],
    skills: [],
    journals: [],
    mistakePatterns: [],
    actions: [],
    reviews: [],
    suggestedLinks: [],
    updatesToExistingKnowledge: [],
  };

  it("keeps the evidence a provider returns for insights and updates", () => {
    const parsed = DistillResultSchema.parse({
      ...base,
      insights: [{ title: "t", content: "c", evidence: "a quote" }],
      updatesToExistingKnowledge: [
        {
          targetType: "INSIGHT",
          targetId: "i1",
          updateType: "APPEND",
          proposedChange: "more",
          reason: "r",
          evidence: "another quote",
        },
      ],
    });
    expect(parsed.insights[0].evidence).toBe("a quote");
    expect(parsed.updatesToExistingKnowledge[0].evidence).toBe("another quote");
  });

  it("asks the model for a verbatim investor quote on insights and updates", () => {
    const prompt = buildDistillPrompt(
      { messages },
      { relatedInsights: [] },
    );
    expect(prompt.match(/"evidence":/g)).toHaveLength(2);
    expect(prompt).toMatch(/word for word/i);
  });
});

describe("FallbackProvider evidence", () => {
  const reflection =
    "I finally understand that a single speculative gambling mistake can interrupt my whole compounding process and reset the game.";

  it("cites the investor message a new insight was taken from", async () => {
    const result = await new FallbackProvider().distillConversation(
      { messages: [{ role: "USER", content: reflection }] },
      { relatedInsights: [] },
    );
    expect(result.insights).toHaveLength(1);
    expect(result.insights[0].evidence).toBe(reflection);
  });

  it("cites the investor message behind a proposed update", async () => {
    const result = await new FallbackProvider().distillConversation(
      { messages: [{ role: "USER", content: reflection }] },
      {
        relatedInsights: [
          {
            id: "i1",
            title: "Protect the compounding process",
            content: "A speculative gambling mistake interrupts compounding.",
          },
        ],
      },
    );
    expect(result.updatesToExistingKnowledge).toHaveLength(1);
    expect(result.updatesToExistingKnowledge[0].evidence).toBe(reflection);
  });
});
