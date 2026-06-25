/**
 * tests/ai/anthropic.test.ts
 *
 * Tests the AnthropicProvider fallback-on-error behavior:
 * - When the Anthropic SDK throws, methods delegate to FallbackProvider.
 * - When the SDK returns malformed/non-JSON text, methods also delegate.
 *
 * The mock ensures no real network calls are made regardless of ANTHROPIC_API_KEY.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

// ---- Mock @anthropic-ai/sdk BEFORE importing AnthropicProvider ----
const mockCreate = vi.fn();

vi.mock("@anthropic-ai/sdk", () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      messages: { create: mockCreate },
    })),
  };
});

// Now import after the mock is in place
import { AnthropicProvider } from "@/lib/ai/anthropic";
import { TRAFFIC_LIGHTS, RECOMMENDATIONS, CLASSIFICATIONS } from "@/lib/types";

const ai = new AnthropicProvider();

const baseDecisionInput = {
  market: "US_STOCKS" as const,
  strategyType: "LONG_TERM_VALUE" as const,
  thesis: "Strong earnings",
  stopLoss: "-10%",
  invalidation: "Thesis broken",
  exitPlan: "Take profit at fair value",
  positionSize: "3%",
};

const emptyContext = {
  similarActions: [],
  relevantSkills: [],
  pastFailures: [],
};

function makeTextResponse(text: string) {
  return {
    content: [{ type: "text" as const, text }],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AnthropicProvider fallback on SDK error", () => {
  it("decisionCheck returns valid fallback result when SDK throws", async () => {
    mockCreate.mockRejectedValue(new Error("Network error"));

    const result = await ai.decisionCheck(baseDecisionInput, emptyContext);

    expect(TRAFFIC_LIGHTS).toContain(result.trafficLight);
    expect(RECOMMENDATIONS).toContain(result.recommendation);
    expect(CLASSIFICATIONS).toContain(result.classification);
    expect(typeof result.rationalityScore).toBe("number");
    expect(result.rationalityScore).toBeGreaterThanOrEqual(1);
    expect(result.rationalityScore).toBeLessThanOrEqual(10);
    expect(Array.isArray(result.riskFlags)).toBe(true);
    expect(Array.isArray(result.missingAssumptions)).toBe(true);
    expect(Array.isArray(result.suggestedQuestions)).toBe(true);
    expect(typeof result.summary).toBe("string");
    expect(result.summary.length).toBeGreaterThan(0);
  });

  it("completeRecord returns valid fallback result when SDK throws", async () => {
    mockCreate.mockRejectedValue(new Error("Auth error"));

    const result = await ai.completeRecord({
      assetName: "AAPL",
      market: "US_STOCKS",
    });

    expect(Array.isArray(result.followUpQuestions)).toBe(true);
    expect(result.followUpQuestions.length).toBeGreaterThan(0);
    expect(typeof result.summary).toBe("string");
    expect(result.summary.length).toBeGreaterThan(0);
  });

  it("reviewAction returns valid fallback result when SDK throws", async () => {
    mockCreate.mockRejectedValue(new Error("Timeout"));

    const result = await ai.reviewAction(
      { assetName: "BTC", market: "WEB3", confidence: 5 },
      { actionId: "x", score: 3, thesisCorrect: false },
    );

    expect(Array.isArray(result.mismatches)).toBe(true);
    expect(Array.isArray(result.insights)).toBe(true);
    expect(typeof result.suggestedLesson).toBe("string");
  });

  it("extractSkill returns valid fallback result when SDK throws", async () => {
    mockCreate.mockRejectedValue(new Error("Rate limit"));

    const result = await ai.extractSkill(
      {
        assetName: "ETH",
        market: "WEB3",
        strategyType: "SHORT_TERM_SENTIMENT",
      },
      null,
    );

    expect(typeof result.name).toBe("string");
    expect(result.name.length).toBeGreaterThan(0);
    expect(typeof result.market).toBe("string");
  });
});

describe("AnthropicProvider fallback on SDK error — summarizeJournal / suggestPatterns", () => {
  const baseJournalInput = {
    title: "Week 25 Review",
    marketView: "Bullish on tech",
    macroThoughts: "Rate cuts expected",
    sectorThoughts: null,
    mistakesThisWeek: "Chased momentum",
    lessonsThisWeek: "Wait for pullback",
    newIdeas: null,
  };

  it("summarizeJournal returns valid fallback shape when SDK throws", async () => {
    mockCreate.mockRejectedValue(new Error("Network error"));

    const result = await ai.summarizeJournal(baseJournalInput);

    expect(Array.isArray(result.themes)).toBe(true);
    expect(Array.isArray(result.linkedSkillSuggestions)).toBe(true);
  });

  it("summarizeJournal returns valid fallback shape when SDK returns non-JSON", async () => {
    mockCreate.mockResolvedValue(
      makeTextResponse("Sorry, I cannot help with that."),
    );

    const result = await ai.summarizeJournal(baseJournalInput);

    expect(Array.isArray(result.themes)).toBe(true);
    expect(Array.isArray(result.linkedSkillSuggestions)).toBe(true);
  });

  it("suggestPatterns returns [] fallback when SDK throws", async () => {
    mockCreate.mockRejectedValue(new Error("Rate limit"));

    const result = await ai.suggestPatterns([]);

    expect(result).toEqual([]);
  });

  it("suggestPatterns returns [] fallback when SDK returns non-JSON", async () => {
    mockCreate.mockResolvedValue(
      makeTextResponse("I cannot process this request."),
    );

    const result = await ai.suggestPatterns([
      {
        action: { id: "a1", assetName: "BTC", market: "WEB3" },
        review: { score: 3, thesisCorrect: false, whatWentWrong: "FOMO entry" },
      },
    ]);

    expect(Array.isArray(result)).toBe(true);
  });
});

describe("AnthropicProvider fallback on malformed/non-JSON response", () => {
  it("decisionCheck falls back when SDK returns non-JSON prose", async () => {
    mockCreate.mockResolvedValue(
      makeTextResponse("Sorry, I cannot help with that."),
    );

    const result = await ai.decisionCheck(baseDecisionInput, emptyContext);

    expect(TRAFFIC_LIGHTS).toContain(result.trafficLight);
    expect(RECOMMENDATIONS).toContain(result.recommendation);
  });

  it("decisionCheck falls back when SDK returns structurally invalid JSON", async () => {
    mockCreate.mockResolvedValue(
      makeTextResponse('{"trafficLight": "MAYBE", "recommendation": "YOLO"}'),
    );

    const result = await ai.decisionCheck(baseDecisionInput, emptyContext);

    // MAYBE and YOLO are not valid enum values, so Zod parse fails → fallback
    expect(TRAFFIC_LIGHTS).toContain(result.trafficLight);
    expect(RECOMMENDATIONS).toContain(result.recommendation);
  });

  it("completeRecord falls back when SDK returns non-JSON", async () => {
    mockCreate.mockResolvedValue(
      makeTextResponse("Here are some questions..."),
    );

    const result = await ai.completeRecord({ assetName: "TSLA" });

    expect(Array.isArray(result.followUpQuestions)).toBe(true);
    expect(typeof result.summary).toBe("string");
  });

  it("decisionCheck overwrites id arrays from context, not model output", async () => {
    const validReport = {
      summary: "Test summary",
      similarCaseIds: ["wrong-id-1", "wrong-id-2"],
      relevantSkillIds: ["wrong-skill-1"],
      matchedPatternIds: ["wrong-pattern-1"],
      riskFlags: [],
      missingAssumptions: [],
      suggestedQuestions: [],
      rationalityScore: 8,
      classification: "PLANNED",
      trafficLight: "GREEN",
      recommendation: "PROCEED_WITH_PLAN",
    };
    mockCreate.mockResolvedValue(makeTextResponse(JSON.stringify(validReport)));

    const contextWithIds = {
      similarActions: [
        { action: { id: "real-action-1" }, score: 0.9 },
        { action: { id: "real-action-2" }, score: 0.8 },
      ],
      relevantSkills: [
        { skill: { id: "real-skill-1", name: "Skill 1" }, score: 0.7 },
      ],
      pastFailures: [{ action: { id: "real-failure-1" }, score: 0.6 }],
    };

    const result = await ai.decisionCheck(baseDecisionInput, contextWithIds);

    // The model returned wrong IDs but we overwrite with context-derived IDs
    expect(result.similarCaseIds).toEqual(["real-action-1", "real-action-2"]);
    expect(result.relevantSkillIds).toEqual(["real-skill-1"]);
    expect(result.matchedPatternIds).toEqual(["real-failure-1"]);
    // But textual fields from the model are kept
    expect(result.trafficLight).toBe("GREEN");
    expect(result.recommendation).toBe("PROCEED_WITH_PLAN");
    expect(result.summary).toBe("Test summary");
  });
});
