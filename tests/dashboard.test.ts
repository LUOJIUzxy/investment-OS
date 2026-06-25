import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createAction } from "@/lib/storage/actions";
import { upsertReview } from "@/lib/storage/reviews";
import { createSkill, reviseSkill } from "@/lib/storage/skills";
import { getDashboard } from "@/lib/dashboard";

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

describe("getDashboard()", () => {
  it("returns zero counts when the DB is empty", async () => {
    const d = await getDashboard();
    expect(d.counts).toEqual({ actions: 0, reviews: 0, skills: 0 });
    expect(d.pendingReviews).toEqual([]);
    expect(d.recentSkills).toEqual([]);
    expect(d.strategyPerformance).toHaveLength(5); // one per strategy
    expect(d.topMistakes).toEqual([]);
    expect(d.todaysFocus).toBeNull();
  });

  it("counts actions, reviews, skills correctly", async () => {
    const a1 = await createAction({
      assetName: "AAPL",
      ticker: "AAPL",
      market: "US_STOCKS",
      actionType: "BUY",
      strategyType: "LONG_TERM_VALUE",
      time: new Date().toISOString(),
    } as any);
    const a2 = await createAction({
      assetName: "BTC",
      market: "WEB3",
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      time: new Date().toISOString(),
    } as any);
    await upsertReview({ actionId: a1.id, score: 8, thesisCorrect: true });
    await createSkill({
      name: "Buy on support",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
      relatedCaseIds: [],
    });

    const d = await getDashboard();
    expect(d.counts.actions).toBe(2);
    expect(d.counts.reviews).toBe(1);
    expect(d.counts.skills).toBe(1);
  });

  it("pendingReviews includes only unreviewed actions", async () => {
    const a1 = await createAction({
      assetName: "AAPL",
      ticker: "AAPL",
      market: "US_STOCKS",
      actionType: "BUY",
      strategyType: "LONG_TERM_VALUE",
      time: new Date().toISOString(),
    } as any);
    const a2 = await createAction({
      assetName: "TSLA",
      ticker: "TSLA",
      market: "US_STOCKS",
      actionType: "SELL",
      strategyType: "SHORT_TERM_SENTIMENT",
      time: new Date().toISOString(),
    } as any);
    // a1 gets reviewed; a2 does not
    await upsertReview({ actionId: a1.id, score: 7 });

    const d = await getDashboard();
    expect(d.pendingReviews).toHaveLength(1);
    expect(d.pendingReviews[0].id).toBe(a2.id);
    expect(d.pendingReviews[0].asset.name).toBe("TSLA");
  });

  it("pendingReviews is capped at 10", async () => {
    for (let i = 0; i < 12; i++) {
      await createAction({
        assetName: `Asset${i}`,
        market: "US_STOCKS",
        actionType: "BUY",
        strategyType: "LONG_TERM_VALUE",
        time: new Date(Date.now() + i * 1000).toISOString(),
      } as any);
    }
    const d = await getDashboard();
    expect(d.pendingReviews.length).toBeLessThanOrEqual(10);
  });

  it("strategyPerformance computes reviewedCases, thesisAccuracy, avgScore for a seeded strategy", async () => {
    // Two LONG_TERM_VALUE actions with reviews
    const a1 = await createAction({
      assetName: "AAPL",
      ticker: "AAPL",
      market: "US_STOCKS",
      actionType: "BUY",
      strategyType: "LONG_TERM_VALUE",
      time: new Date().toISOString(),
      confidence: 4,
    } as any);
    const a2 = await createAction({
      assetName: "MSFT",
      ticker: "MSFT",
      market: "US_STOCKS",
      actionType: "BUY",
      strategyType: "LONG_TERM_VALUE",
      time: new Date().toISOString(),
      confidence: 2,
    } as any);
    // One action with no review (should not be counted in reviewedCases)
    await createAction({
      assetName: "GOOGL",
      ticker: "GOOGL",
      market: "US_STOCKS",
      actionType: "HOLD",
      strategyType: "LONG_TERM_VALUE",
      time: new Date().toISOString(),
    } as any);

    await upsertReview({ actionId: a1.id, score: 8, thesisCorrect: true });
    await upsertReview({ actionId: a2.id, score: 6, thesisCorrect: false });

    const d = await getDashboard();
    const ltv = d.strategyPerformance.find(
      (s) => s.strategy === "LONG_TERM_VALUE",
    );
    expect(ltv).toBeDefined();
    expect(ltv!.reviewedCases).toBe(2);
    // thesisAccuracy: 1 out of 2 = 0.5
    expect(ltv!.thesisAccuracy).toBeCloseTo(0.5);
    // avgScore: (8 + 6) / 2 = 7
    expect(ltv!.avgScore).toBeCloseTo(7);
    // avgConfidence: (4 + 2) / 2 = 3
    expect(ltv!.avgConfidence).toBeCloseTo(3);
  });

  it("strategyPerformance is 0 for strategies with no reviewed actions", async () => {
    const d = await getDashboard();
    for (const perf of d.strategyPerformance) {
      expect(perf.reviewedCases).toBe(0);
      expect(perf.thesisAccuracy).toBe(0);
      expect(perf.avgScore).toBe(0);
      expect(perf.avgConfidence).toBe(0);
    }
  });

  it("thesisAccuracy ignores reviews where thesisCorrect is null", async () => {
    const a1 = await createAction({
      assetName: "ETH",
      market: "WEB3",
      actionType: "BUY",
      strategyType: "EVENT_DRIVEN",
      time: new Date().toISOString(),
    } as any);
    const a2 = await createAction({
      assetName: "SOL",
      market: "WEB3",
      actionType: "BUY",
      strategyType: "EVENT_DRIVEN",
      time: new Date().toISOString(),
    } as any);
    // a1 has thesisCorrect=true, a2 has thesisCorrect=undefined (null)
    await upsertReview({ actionId: a1.id, score: 7, thesisCorrect: true });
    await upsertReview({ actionId: a2.id, score: 5 }); // no thesisCorrect

    const d = await getDashboard();
    const ed = d.strategyPerformance.find((s) => s.strategy === "EVENT_DRIVEN");
    expect(ed).toBeDefined();
    expect(ed!.reviewedCases).toBe(2);
    // Only 1 of 1 non-null thesisCorrect rows is true → 1.0
    expect(ed!.thesisAccuracy).toBeCloseTo(1.0);
  });

  it("recentSkills excludes superseded versions", async () => {
    const s1 = await createSkill({
      name: "Base skill",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
      relatedCaseIds: [],
    });
    // Revise s1 → s2 supersedes s1
    const s2 = await reviseSkill(s1.id, {
      name: "Revised skill",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
      relatedCaseIds: [],
    });
    // s3 is an independent skill (no previous version)
    const s3 = await createSkill({
      name: "Independent skill",
      market: "A_SHARES",
      strategyType: "SHORT_TERM_SENTIMENT",
      relatedCaseIds: [],
    });

    const d = await getDashboard();
    const skillIds = d.recentSkills.map((s) => s.id);
    // s2 and s3 should appear; s1 (superseded) should NOT
    expect(skillIds).toContain(s2.id);
    expect(skillIds).toContain(s3.id);
    expect(skillIds).not.toContain(s1.id);
  });

  it("topMistakes is empty (pattern engine arrives in V1.5)", async () => {
    const d = await getDashboard();
    expect(d.topMistakes).toEqual([]);
  });

  it("todaysFocus is null when no reviews and no patterns", async () => {
    const d = await getDashboard();
    expect(d.todaysFocus).toBeNull();
  });

  it("todaysFocus surfaces a low-score review as a calm reminder", async () => {
    const a = await createAction({
      assetName: "PANIC_SELL",
      market: "US_STOCKS",
      actionType: "SELL",
      strategyType: "SHORT_TERM_SENTIMENT",
      time: new Date().toISOString(),
    } as any);
    await upsertReview({
      actionId: a.id,
      score: 3,
      thesisCorrect: false,
      whatWentWrong: "Panic sold at the bottom",
      lesson: "Do not sell in panic",
    });

    const d = await getDashboard();
    expect(d.todaysFocus).not.toBeNull();
    expect(d.todaysFocus!.title).toBeTruthy();
    expect(d.todaysFocus!.detail).toBeTruthy();
    expect(d.todaysFocus!.light).toBe("YELLOW");
  });

  it("todaysFocus is null when all reviews are high-scoring and thesis correct", async () => {
    const a = await createAction({
      assetName: "GOOD_TRADE",
      market: "US_STOCKS",
      actionType: "BUY",
      strategyType: "LONG_TERM_VALUE",
      time: new Date().toISOString(),
    } as any);
    await upsertReview({ actionId: a.id, score: 9, thesisCorrect: true });

    const d = await getDashboard();
    expect(d.todaysFocus).toBeNull();
  });
});
