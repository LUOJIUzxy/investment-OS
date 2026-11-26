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

  it("tells the coach when to search past conversations and not to guess", () => {
    const p = buildDiscussSystemPrompt();
    expect(p).toMatch(/search_past_conversations/);
    expect(p).toMatch(/most turns need no search/i);
    expect(p).toMatch(/rather than guess/i);
  });

  it("tells the coach when to offer a rule as a form", () => {
    const p = buildDiscussSystemPrompt();
    expect(p).toMatch(/present_form/);
    expect(p).toMatch(/skill_card/);
    expect(p).toMatch(/in their own words/i);
  });
});

describe("renderDiscussMemory", () => {
  it("returns null when there is nothing to show", () => {
    expect(renderDiscussMemory(empty)).toBeNull();
    expect(renderDiscussMemory(empty, { timeline: [] })).toBeNull();
  });

  it("shows each retrieved entry with its content, not just its title", () => {
    const note = renderDiscussMemory({
      ...empty,
      insights: [
        {
          id: "i1",
          title: "Protect the compounding process",
          content: "Never interrupt it unnecessarily.",
        },
      ],
    });
    expect(note).toBe(
      [
        "<relevant_memory>",
        "Most relevant entries:",
        "- Insight: Protect the compounding process — Never interrupt it unnecessarily.",
        "</relevant_memory>",
      ].join("\n"),
    );
  });

  it("renders every knowledge type with the fields that describe it", () => {
    const note = renderDiscussMemory({
      principles: [{ id: "p1", title: "Size small", content: "Survive first." }],
      insights: [],
      skills: [
        {
          id: "s1",
          name: "Breakout entry",
          scenario: "Range break on volume",
          executionRule: "Enter a third, add on retest",
        },
        { id: "s2", name: "Bare skill", scenario: null, executionRule: null },
      ],
      mistakePatterns: [
        {
          id: "m1",
          key: "fomo",
          name: "FOMO chase",
          description: "Buying after a vertical move",
        },
      ],
    });
    expect(note).toBe(
      [
        "<relevant_memory>",
        "Most relevant entries:",
        "- Principle: Size small — Survive first.",
        "- Skill: Breakout entry — Range break on volume Enter a third, add on retest",
        "- Skill: Bare skill",
        "- Mistake pattern: FOMO chase — Buying after a vertical move",
        "</relevant_memory>",
      ].join("\n"),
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

  it("spends a fixed token budget in rank order: whole entry, else title only, else nothing", () => {
    // Budget 20 tokens at ~4 characters per token.
    //   "- Principle: A — " + 40 chars = 57 chars → 15 tokens, fits (5 left)
    //   insight B with 100 chars of content does not fit; "- Insight: B" is
    //   12 chars → 3 tokens, fits as a title (2 left)
    //   "- Skill: C" is 10 chars → 3 tokens, does not fit
    const note = renderDiscussMemory(
      {
        principles: [{ id: "p", title: "A", content: "x".repeat(40) }],
        insights: [{ id: "i", title: "B", content: "y".repeat(100) }],
        skills: [{ id: "s", name: "C", scenario: null, executionRule: null }],
        mistakePatterns: [],
      },
      { budgetTokens: 20 },
    );
    expect(note).toBe(
      [
        "<relevant_memory>",
        "Most relevant entries:",
        `- Principle: A — ${"x".repeat(40)}`,
        "- Insight: B",
        "</relevant_memory>",
      ].join("\n"),
    );
  });

  it("opens with a short timeline of recent conversations, oldest first", () => {
    const note = renderDiscussMemory(empty, {
      timeline: [
        { title: "Semis", updatedAt: new Date("2026-07-03T09:00:00Z") },
        {
          title: "Meme coin regret",
          updatedAt: new Date("2026-07-01T09:00:00Z"),
        },
      ],
    });
    expect(note).toBe(
      [
        "<relevant_memory>",
        "Recent conversations (oldest first):",
        "- 2026-07-01: Meme coin regret",
        "- 2026-07-03: Semis",
        "</relevant_memory>",
      ].join("\n"),
    );
  });

  it("keeps the timeline to the five most recent titled conversations", () => {
    const timeline = [
      { title: null, updatedAt: new Date("2026-07-09T09:00:00Z") },
      ...[8, 7, 6, 5, 4, 3].map((d) => ({
        title: `talk ${d}`,
        updatedAt: new Date(`2026-07-0${d}T09:00:00Z`),
      })),
    ];
    const note = renderDiscussMemory(empty, { timeline })!;
    expect(note.split("\n").slice(2, -1)).toEqual([
      "- 2026-07-04: talk 4",
      "- 2026-07-05: talk 5",
      "- 2026-07-06: talk 6",
      "- 2026-07-07: talk 7",
      "- 2026-07-08: talk 8",
    ]);
  });

  it("puts the timeline before the entries when both exist", () => {
    const note = renderDiscussMemory(
      {
        ...empty,
        insights: [{ id: "i1", title: "Patience", content: "Wait." }],
      },
      {
        timeline: [
          { title: "Semis", updatedAt: new Date("2026-07-03T09:00:00Z") },
        ],
      },
    );
    expect(note).toBe(
      [
        "<relevant_memory>",
        "Recent conversations (oldest first):",
        "- 2026-07-03: Semis",
        "Most relevant entries:",
        "- Insight: Patience — Wait.",
        "</relevant_memory>",
      ].join("\n"),
    );
  });
});
