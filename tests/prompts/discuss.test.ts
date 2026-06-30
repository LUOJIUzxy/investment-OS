import { describe, it, expect } from "vitest";
import { buildDiscussSystemPrompt } from "@/lib/prompts/discuss";
import type { RelevantMemoryContext } from "@/lib/memory";

const empty: RelevantMemoryContext = {
  principles: [],
  insights: [],
  skills: [],
  mistakePatterns: [],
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

  it("renders principles before insights in the memory section", () => {
    const prompt = buildDiscussSystemPrompt({
      principles: [
        { id: "p1", title: "Protect the Compounding Process", content: "..." },
      ],
      insights: [
        { id: "i1", title: "Discipline compounds returns", content: "..." },
      ],
      skills: [],
      mistakePatterns: [],
    });
    expect(prompt).toMatch(/Relevant memory/i);
    // Both render, and the principle appears strictly before the insight —
    // guards the "principles first" ordering, not just their presence.
    const principleIdx = prompt.indexOf("Protect the Compounding Process");
    const insightIdx = prompt.indexOf("Discipline compounds returns");
    expect(principleIdx).toBeGreaterThanOrEqual(0);
    expect(insightIdx).toBeGreaterThanOrEqual(0);
    expect(principleIdx).toBeLessThan(insightIdx);
  });
});
