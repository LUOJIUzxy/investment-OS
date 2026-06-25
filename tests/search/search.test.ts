import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createAction } from "@/lib/storage/actions";
import { upsertReview } from "@/lib/storage/reviews";
import { createSkill } from "@/lib/storage/skills";
import {
  search,
  findSimilarActions,
  findSimilarSkills,
  findPastFailures,
} from "@/lib/search/index";

// ─── DB reset ───────────────────────────────────────────────────────────────
beforeEach(async () => {
  await prisma.investmentReview.deleteMany();
  await prisma.decisionCheck.deleteMany();
  await prisma.investmentAction.deleteMany();
  await prisma.investmentSkill.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.tag.deleteMany();
  await prisma.mistakePattern.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ─── Helpers ─────────────────────────────────────────────────────────────────
async function makeAction(overrides: Record<string, unknown> = {}) {
  return createAction({
    assetName: "NVDA",
    ticker: "NVDA",
    market: "US_STOCKS",
    actionType: "BUY",
    strategyType: "LONG_TERM_VALUE",
    time: new Date().toISOString(),
    ...overrides,
  } as any);
}

async function makeSkill(overrides: Record<string, unknown> = {}) {
  return createSkill({
    name: "Default Skill",
    market: "US_STOCKS",
    strategyType: "LONG_TERM_VALUE",
    relatedCaseIds: [],
    ...overrides,
  } as any);
}

// ─── Tests ───────────────────────────────────────────────────────────────────

describe("search() keyword scoring", () => {
  it("finds an action by reason keyword and ranks better match first", async () => {
    const a1 = await makeAction({
      assetName: "NVDA",
      reason: "semiconductor chip demand surge",
    });
    const a2 = await makeAction({
      assetName: "TSLA",
      ticker: "TSLA",
      reason: "EV momentum play",
    });
    // a1 has 2 keyword matches for "semiconductor chip", a2 has 0
    const result = await search({ q: "semiconductor chip" });
    expect(result.actions.length).toBeGreaterThanOrEqual(1);
    expect(result.actions[0].action.id).toBe(a1.id);
  });

  it("finds an action matching asset name keyword", async () => {
    const a1 = await makeAction({
      assetName: "Bitcoin",
      ticker: undefined,
      market: "WEB3",
    });
    const a2 = await makeAction({
      assetName: "Ethereum",
      ticker: undefined,
      market: "WEB3",
    });
    const result = await search({ q: "bitcoin" });
    expect(result.actions.length).toBeGreaterThanOrEqual(1);
    expect(result.actions[0].action.id).toBe(a1.id);
  });

  it("finds a skill by name keyword", async () => {
    const s1 = await makeSkill({
      name: "Momentum breakout entry",
      scenario: "Price breaks above resistance",
    });
    const s2 = await makeSkill({
      name: "Value accumulation",
      scenario: "Buying dips in fundamentally strong stocks",
    });
    const result = await search({ q: "momentum breakout" });
    expect(result.skills.length).toBeGreaterThanOrEqual(1);
    expect(result.skills[0].skill.id).toBe(s1.id);
  });
});

describe("search() structured filters", () => {
  it("market filter narrows actions to matching market only", async () => {
    await makeAction({
      market: "US_STOCKS",
      assetName: "NVDA",
      ticker: "NVDA",
    });
    await makeAction({ market: "WEB3", assetName: "BTC", ticker: undefined });
    const result = await search({ market: "WEB3" });
    expect(result.actions.length).toBe(1);
    expect(result.actions[0].action.market).toBe("WEB3");
  });

  it("strategyType filter narrows results", async () => {
    await makeAction({ strategyType: "SHORT_TERM_SENTIMENT" });
    await makeAction({ strategyType: "LONG_TERM_VALUE" });
    const result = await search({ strategyType: "SHORT_TERM_SENTIMENT" });
    expect(result.actions.length).toBe(1);
    expect(result.actions[0].action.strategyType).toBe("SHORT_TERM_SENTIMENT");
  });

  it("dateFrom and dateTo filter actions by time", async () => {
    const old = new Date("2023-01-01T00:00:00.000Z").toISOString();
    const recent = new Date("2025-01-01T00:00:00.000Z").toISOString();
    await makeAction({ time: old });
    await makeAction({ time: recent });
    const result = await search({
      dateFrom: "2024-01-01",
      dateTo: "2026-01-01",
    });
    expect(result.actions.length).toBe(1);
    expect(new Date((result.actions[0].action as any).time).getFullYear()).toBe(
      2025,
    );
  });

  it("tags filter narrows actions", async () => {
    await makeAction({ tags: ["ai", "semis"] });
    await makeAction({ tags: ["ev", "battery"] });
    const result = await search({ tags: ["ai"] });
    expect(result.actions.length).toBe(1);
    expect(
      (result.actions[0].action as any).tags.some((t: any) => t.name === "ai"),
    ).toBe(true);
  });

  it("minScore filter on review score", async () => {
    const a1 = await makeAction({ assetName: "NVDA", ticker: "NVDA" });
    const a2 = await makeAction({ assetName: "TSLA", ticker: "TSLA" });
    await upsertReview({ actionId: a1.id, score: 8 });
    await upsertReview({ actionId: a2.id, score: 3 });
    const result = await search({ minScore: 7 });
    expect(result.actions.length).toBe(1);
    expect(result.actions[0].action.id).toBe(a1.id);
  });

  it("maxScore filter on review score", async () => {
    const a1 = await makeAction({ assetName: "NVDA", ticker: "NVDA" });
    const a2 = await makeAction({ assetName: "TSLA", ticker: "TSLA" });
    await upsertReview({ actionId: a1.id, score: 8 });
    await upsertReview({ actionId: a2.id, score: 3 });
    const result = await search({ maxScore: 5 });
    expect(result.actions.length).toBe(1);
    expect(result.actions[0].action.id).toBe(a2.id);
  });

  it("thesisCorrect filter works", async () => {
    const a1 = await makeAction({ assetName: "NVDA", ticker: "NVDA" });
    const a2 = await makeAction({ assetName: "TSLA", ticker: "TSLA" });
    await upsertReview({ actionId: a1.id, thesisCorrect: true });
    await upsertReview({ actionId: a2.id, thesisCorrect: false });
    const result = await search({ thesisCorrect: false });
    expect(result.actions.length).toBe(1);
    expect(result.actions[0].action.id).toBe(a2.id);
  });

  it("minConfidence filter on action confidence field", async () => {
    await makeAction({ confidence: 5 });
    await makeAction({ confidence: 2 });
    const result = await search({ minConfidence: 4 });
    expect(result.actions.length).toBe(1);
    expect((result.actions[0].action as any).confidence).toBe(5);
  });

  it("types filter returns only requested types", async () => {
    await makeAction({});
    await makeSkill({});
    const actionsOnly = await search({ types: ["action"] });
    expect(actionsOnly.skills.length).toBe(0);
    expect(actionsOnly.actions.length).toBe(1);

    const skillsOnly = await search({ types: ["skill"] });
    expect(skillsOnly.actions.length).toBe(0);
    expect(skillsOnly.skills.length).toBe(1);
  });
});

describe("findPastFailures()", () => {
  it("returns actions with review.score <= 4", async () => {
    const fail = await makeAction({ assetName: "FAIL", ticker: "FAIL" });
    const win = await makeAction({ assetName: "WIN", ticker: "WIN" });
    await upsertReview({ actionId: fail.id, score: 3 });
    await upsertReview({ actionId: win.id, score: 8 });
    const failures = await findPastFailures({});
    expect(failures.some((f) => f.action.id === fail.id)).toBe(true);
    expect(failures.some((f) => f.action.id === win.id)).toBe(false);
  });

  it("returns actions where thesisCorrect === false even if score is high", async () => {
    const a = await makeAction({ assetName: "WRONG", ticker: "WRONG" });
    await upsertReview({ actionId: a.id, score: 9, thesisCorrect: false });
    const failures = await findPastFailures({});
    expect(failures.some((f) => f.action.id === a.id)).toBe(true);
  });

  it("excludes actions with score > 4 and thesisCorrect !== false (wins)", async () => {
    const a = await makeAction({ assetName: "GOOD", ticker: "GOOD" });
    await upsertReview({ actionId: a.id, score: 7, thesisCorrect: true });
    const failures = await findPastFailures({});
    expect(failures.some((f) => f.action.id === a.id)).toBe(false);
  });

  it("excludes unreviewed actions", async () => {
    await makeAction({ assetName: "NOREVIEW" });
    const failures = await findPastFailures({});
    expect(failures.length).toBe(0);
  });

  it("respects limit parameter", async () => {
    for (let i = 0; i < 5; i++) {
      const a = await makeAction({ assetName: `FAIL${i}` });
      await upsertReview({ actionId: a.id, score: 2 });
    }
    const failures = await findPastFailures({}, 3);
    expect(failures.length).toBe(3);
  });
});

describe("findSimilarActions()", () => {
  it("returns scored actions sorted desc by score", async () => {
    const a1 = await makeAction({
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
      reason: "value investing in quality",
    });
    const a2 = await makeAction({
      market: "WEB3",
      strategyType: "SHORT_TERM_SENTIMENT",
      reason: "crypto pump play",
    });
    const results = await findSimilarActions({
      q: "value investing",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
    });
    expect(results.length).toBeGreaterThanOrEqual(1);
    // a1 should rank higher than a2 due to keyword + market + strategy match
    const idx1 = results.findIndex((r) => r.action.id === a1.id);
    const idx2 = results.findIndex((r) => r.action.id === a2.id);
    if (idx2 !== -1) {
      expect(idx1).toBeLessThan(idx2);
    }
  });
});

describe("findSimilarSkills()", () => {
  it("returns scored skills sorted desc by score", async () => {
    const s1 = await makeSkill({
      name: "Momentum breakout",
      market: "US_STOCKS",
      strategyType: "SHORT_TERM_SENTIMENT",
      scenario: "Rapid price breakout above resistance",
    });
    const s2 = await makeSkill({
      name: "Long-term accumulation",
      market: "A_SHARES",
      strategyType: "LONG_TERM_VALUE",
      scenario: "Slow accumulation of undervalued positions",
    });
    const results = await findSimilarSkills({
      q: "breakout momentum",
      market: "US_STOCKS",
    });
    expect(results.length).toBeGreaterThanOrEqual(1);
    const idx1 = results.findIndex((r) => r.skill.id === s1.id);
    const idx2 = results.findIndex((r) => r.skill.id === s2.id);
    if (idx2 !== -1) {
      expect(idx1).toBeLessThan(idx2);
    }
  });
});
