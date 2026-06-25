import { describe, it, expect } from "vitest";
import { FallbackProvider } from "@/lib/ai/fallback";
const ai = new FallbackProvider();

it("asks follow-ups for missing fields", async () => {
  const r = await ai.completeRecord({
    assetName: "BTC",
    market: "WEB3",
    actionType: "BUY",
    strategyType: "SHORT_TERM_SENTIMENT",
  });
  expect(r.followUpQuestions.some((q) => /stop|loss|invalidat/i.test(q))).toBe(
    true,
  );
  expect(r.summary.length).toBeGreaterThan(0);
});

it("flags expectation vs reality mismatch in review", async () => {
  const action = {
    assetName: "BTC",
    market: "WEB3",
    strategyType: "SHORT_TERM_SENTIMENT",
    expectedOutcome: "quick 20% bounce",
    confidence: 5,
    stopLoss: null,
  } as any;
  const r = await ai.reviewAction(action, {
    actionId: "x",
    actualOutcome: "dropped 15%",
    thesisCorrect: false,
    score: 3,
  });
  expect(r.mismatches.length).toBeGreaterThan(0);
  expect(r.suggestedLesson.length).toBeGreaterThan(0);
});

it("decision check goes RED on matched failure pattern", async () => {
  const ctx = {
    similarActions: [],
    relevantSkills: [],
    pastFailures: [{ action: { id: "p1" }, score: 5 } as any],
  };
  const r = await ai.decisionCheck(
    {
      market: "A_SHARES",
      strategyType: "SHORT_TERM_SENTIMENT",
      emotionalState: "fomo",
    } as any,
    ctx as any,
  );
  expect(r.trafficLight).toBe("RED");
  // No positionSize provided → must be the avoid recommendation.
  expect(r.recommendation).toBe("AVOID_IMPULSIVE_ACTION");
});

it("decision check YELLOW when assumptions missing, GREEN when complete & calm", async () => {
  const y = await ai.decisionCheck(
    { market: "US_STOCKS", strategyType: "LONG_TERM_VALUE" } as any,
    { similarActions: [], relevantSkills: [], pastFailures: [] } as any,
  );
  expect(y.trafficLight).toBe("YELLOW");
  // 5 missing assumptions, 0 emotional flags → 10 - 1.5*5 = 2.5 → round → 3.
  expect(y.rationalityScore).toBe(3);
  const g = await ai.decisionCheck(
    {
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
      thesis: "earnings compounding",
      stopLoss: "-15%",
      invalidation: "thesis broken if margins fall",
      exitPlan: "trim at fair value",
      positionSize: "3%",
    } as any,
    { similarActions: [], relevantSkills: [], pastFailures: [] } as any,
  );
  expect(g.trafficLight).toBe("GREEN");
  // 0 missing assumptions, 0 emotional flags → 10.
  expect(g.rationalityScore).toBe(10);
});

it("extracts a specific, non-generic skill", async () => {
  const action = {
    assetName: "ChinaThemeX",
    market: "A_SHARES",
    strategyType: "SHORT_TERM_SENTIMENT",
    emotionalState: "fomo",
    marketContext: "high-volume climax day",
  } as any;
  const s = await ai.extractSkill(action, {
    actionId: "x",
    whatWentWrong: "chased the top",
    lesson: "wait for pullback",
    score: 3,
  });
  expect(s.name.length).toBeGreaterThan(0);
  expect(s.executionRule && s.executionRule.length).toBeTruthy();
  expect(s.market).toBe("A_SHARES");
});
