import { describe, it, expect } from "vitest";
import {
  buildDiscussSystemPrompt,
  renderDiscussMemory,
} from "@/lib/prompts/discuss";
import type { RelevantMemoryContext } from "@/lib/memory";

const empty: RelevantMemoryContext = {
  principles: [],
  insights: [],
  skills: [],
  mistakePatterns: [],
};

describe("buildDiscussSystemPrompt", () => {
  it("encodes coach behavior: hard rules, single core question, abstraction", () => {
    const p = buildDiscussSystemPrompt();
    expect(p).toMatch(/never give.*buy or sell/i);
    expect(p).toMatch(/price prediction|price target/i);
    expect(p).toMatch(/one .*question/i); // single core question
    expect(p).toMatch(/principle|abstraction|mental model/i); // abstraction layers
    expect(p).not.toMatch(/strict JSON/i); // prose, not JSON
  });

  it("tells the coach how to treat the memory note that follows a user turn", () => {
    // The usage rule lives in the fixed prompt; only the items travel per turn.
    expect(buildDiscussSystemPrompt()).toMatch(/<relevant_memory>/);
    expect(buildDiscussSystemPrompt()).toMatch(/do not overuse/i);
  });
});

describe("renderDiscussMemory", () => {
  it("returns null when nothing was retrieved", () => {
    expect(renderDiscussMemory(empty)).toBeNull();
  });

  it("lists each retrieved item inside a relevant_memory block", () => {
    const note = renderDiscussMemory({
      ...empty,
      insights: [
        { id: "i1", title: "Protect the compounding process", content: "..." },
      ],
    });
    expect(note).toBe(
      "<relevant_memory>\n- Insight: Protect the compounding process\n</relevant_memory>",
    );
  });

  it("renders principles before insights", () => {
    const note = renderDiscussMemory({
      principles: [
        { id: "p1", title: "Protect the Compounding Process", content: "..." },
      ],
      insights: [
        { id: "i1", title: "Discipline compounds returns", content: "..." },
      ],
      skills: [],
      mistakePatterns: [],
    })!;
    // Both render, and the principle appears strictly before the insight —
    // guards the "principles first" ordering, not just their presence.
    const principleIdx = note.indexOf("Protect the Compounding Process");
    const insightIdx = note.indexOf("Discipline compounds returns");
    expect(principleIdx).toBeGreaterThanOrEqual(0);
    expect(insightIdx).toBeGreaterThanOrEqual(0);
    expect(principleIdx).toBeLessThan(insightIdx);
  });
});
