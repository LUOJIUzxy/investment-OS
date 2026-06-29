import { describe, it, expect } from "vitest";
import { buildDiscussSystemPrompt } from "@/lib/prompts/discuss";
import type { RelevantMemoryContext } from "@/lib/memory";

const empty: RelevantMemoryContext = {
  insights: [],
  principles: [],
  skills: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  conversations: [],
};

describe("buildDiscussSystemPrompt", () => {
  it("encodes coach behavior: hard rules, single core question, abstraction", () => {
    const p = buildDiscussSystemPrompt(empty);
    expect(p).toMatch(/never give.*buy or sell/i);
    expect(p).toMatch(/price prediction|price target/i);
    expect(p).toMatch(/one .*question/i); // single core question
    expect(p).toMatch(/principle|abstraction|mental model/i); // abstraction layers
    expect(p).not.toMatch(/strict JSON/i); // prose, not JSON
  });

  it("renders a Relevant memory section only when memory exists", () => {
    expect(buildDiscussSystemPrompt(empty)).not.toMatch(/Relevant memory/i);
    const withMem = buildDiscussSystemPrompt({
      ...empty,
      insights: [
        { id: "i1", title: "Protect the compounding process", content: "..." },
      ],
    });
    expect(withMem).toMatch(/Relevant memory/i);
    expect(withMem).toMatch(/Protect the compounding process/);
  });
});
