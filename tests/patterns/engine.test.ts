import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  recomputePatterns,
  detectForReviewedAction,
} from "@/lib/patterns/engine";

// ── helpers ──────────────────────────────────────────────────────────────────

async function createActionWithReview(opts: {
  assetId: string;
  actionType?: string;
  strategyType?: string;
  time?: Date;
  entryPrice?: number;
  emotionalState?: string;
  marketContext?: string;
  stopLoss?: string;
  confidence?: number;
  review: {
    thesisCorrect?: boolean;
    score?: number;
    priceMovement?: string;
    whatWentWrong?: string;
    behavioralMistakes?: string;
  };
}) {
  const action = await prisma.investmentAction.create({
    data: {
      assetId: opts.assetId,
      market: "US_STOCKS",
      actionType: opts.actionType ?? "BUY",
      strategyType: opts.strategyType ?? "SHORT_TERM_SENTIMENT",
      time: opts.time ?? new Date(),
      entryPrice: opts.entryPrice,
      emotionalState: opts.emotionalState,
      marketContext: opts.marketContext,
      stopLoss: opts.stopLoss,
      confidence: opts.confidence,
    },
  });
  const review = await prisma.investmentReview.create({
    data: {
      actionId: action.id,
      ...opts.review,
    },
  });
  return { action, review };
}

async function createAsset(name: string) {
  return prisma.asset.create({
    data: { name, ticker: name, market: "US_STOCKS" },
  });
}

// ── test setup ────────────────────────────────────────────────────────────────

beforeEach(async () => {
  // Delete in FK-safe order
  await prisma.investmentReview.deleteMany();
  await prisma.investmentAction.deleteMany();
  await prisma.mistakePattern.deleteMany();
  await prisma.asset.deleteMany();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ── tests ─────────────────────────────────────────────────────────────────────

describe("recomputePatterns", () => {
  it("fires fomo_chasing for a FOMO short-term failed-thesis BUY", async () => {
    const asset = await createAsset("AAPL");
    await createActionWithReview({
      assetId: asset.id,
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      emotionalState: "fomo, feeling excited",
      review: {
        thesisCorrect: false,
        score: 3,
        priceMovement: "-10%",
      },
    });

    const patterns = await recomputePatterns();

    const fomo = patterns.find((p) => p.key === "fomo_chasing");
    expect(fomo).toBeDefined();
    expect(fomo!.occurrenceCount).toBe(1);
    expect(fomo!.relatedActions).toHaveLength(1);
    expect(fomo!.relatedActions[0].assetId).toBe(asset.id);
  });

  it("does NOT fire any pattern for a clean planned long-term winning action", async () => {
    const asset = await createAsset("MSFT");
    await createActionWithReview({
      assetId: asset.id,
      actionType: "BUY",
      strategyType: "LONG_TERM_VALUE",
      emotionalState: "calm, disciplined",
      marketContext: "solid fundamentals",
      confidence: 3,
      review: {
        thesisCorrect: true,
        score: 8,
        priceMovement: "+20%",
      },
    });

    const patterns = await recomputePatterns();

    // No patterns should be upserted for a clean win
    expect(patterns).toHaveLength(0);
  });

  it("fires averaging_down_losers for two consecutive same-asset losing BUYs with falling price", async () => {
    const asset = await createAsset("TSLA");
    const t1 = new Date("2024-01-01T10:00:00Z");
    const t2 = new Date("2024-01-10T10:00:00Z");

    // First BUY at higher price
    await createActionWithReview({
      assetId: asset.id,
      actionType: "BUY",
      strategyType: "LONG_TERM_VALUE",
      time: t1,
      entryPrice: 200,
      review: {
        thesisCorrect: false,
        score: 3,
        priceMovement: "-15%",
        whatWentWrong: "bought too high",
      },
    });

    // Second BUY at lower price (averaging down)
    await createActionWithReview({
      assetId: asset.id,
      actionType: "BUY",
      strategyType: "LONG_TERM_VALUE",
      time: t2,
      entryPrice: 170,
      review: {
        thesisCorrect: false,
        score: 3,
        priceMovement: "-10%",
        whatWentWrong: "continued averaging down into a loser",
      },
    });

    const patterns = await recomputePatterns();

    const avgDown = patterns.find((p) => p.key === "averaging_down_losers");
    expect(avgDown).toBeDefined();
    // Only the 2nd (lower-price) buy matches → exactly one occurrence
    expect(avgDown!.occurrenceCount).toBe(1);
    expect(avgDown!.relatedActions.length).toBe(1);
  });

  it("correctly sets occurrenceCount and relatedActions for multiple fomo triggers", async () => {
    const asset1 = await createAsset("NVDA");
    const asset2 = await createAsset("AMD");

    await createActionWithReview({
      assetId: asset1.id,
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      emotionalState: "chasing, fomo",
      review: { thesisCorrect: false, score: 2 },
    });

    await createActionWithReview({
      assetId: asset2.id,
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      emotionalState: "excited about breakout",
      review: { thesisCorrect: false, score: 3 },
    });

    const patterns = await recomputePatterns();

    const fomo = patterns.find((p) => p.key === "fomo_chasing");
    expect(fomo).toBeDefined();
    expect(fomo!.occurrenceCount).toBe(2);
    expect(fomo!.relatedActions).toHaveLength(2);
  });

  it("is idempotent — re-running does NOT double counts", async () => {
    const asset = await createAsset("BTC");
    await createActionWithReview({
      assetId: asset.id,
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      emotionalState: "fomo driven",
      review: { thesisCorrect: false, score: 2 },
    });

    const firstRun = await recomputePatterns();
    const secondRun = await recomputePatterns();

    const firstFomo = firstRun.find((p) => p.key === "fomo_chasing");
    const fomo = secondRun.find((p) => p.key === "fomo_chasing");
    expect(firstFomo).toBeDefined();
    expect(fomo).toBeDefined();
    expect(fomo!.occurrenceCount).toBe(1); // NOT 2
    // `set` replaces the relation each run — relatedActions must not append
    expect(firstFomo!.relatedActions.length).toBe(1);
    expect(fomo!.relatedActions.length).toBe(1);
  });

  it("deletes patterns that no longer have occurrences", async () => {
    // Seed a stale MistakePattern with no matching actions
    await prisma.mistakePattern.create({
      data: {
        key: "fomo_chasing",
        name: "FOMO Chasing",
        occurrenceCount: 3,
        cumulativeImpact: 10,
      },
    });

    // No actions at all → recompute should remove the stale pattern
    const patterns = await recomputePatterns();
    expect(patterns.find((p) => p.key === "fomo_chasing")).toBeUndefined();
    expect(await prisma.mistakePattern.count()).toBe(0);
  });

  it("computes severity HIGH when occurrenceCount >= 3", async () => {
    const asset1 = await createAsset("A1");
    const asset2 = await createAsset("A2");
    const asset3 = await createAsset("A3");

    for (const asset of [asset1, asset2, asset3]) {
      await createActionWithReview({
        assetId: asset.id,
        actionType: "BUY",
        strategyType: "SHORT_TERM_SENTIMENT",
        emotionalState: "fomo",
        review: { thesisCorrect: false, score: 2 },
      });
    }

    const patterns = await recomputePatterns();
    const fomo = patterns.find((p) => p.key === "fomo_chasing");
    expect(fomo).toBeDefined();
    expect(fomo!.severity).toBe("HIGH");
    expect(fomo!.occurrenceCount).toBe(3);
  });

  it("computes severity MEDIUM when occurrenceCount >= 2", async () => {
    const asset1 = await createAsset("B1");
    const asset2 = await createAsset("B2");

    for (const asset of [asset1, asset2]) {
      await createActionWithReview({
        assetId: asset.id,
        actionType: "BUY",
        strategyType: "SHORT_TERM_SENTIMENT",
        emotionalState: "fomo",
        review: { thesisCorrect: false, score: 2 },
      });
    }

    const patterns = await recomputePatterns();
    const fomo = patterns.find((p) => p.key === "fomo_chasing");
    expect(fomo).toBeDefined();
    expect(fomo!.severity).toBe("MEDIUM");
  });

  it("computes severity HIGH via the cumulativeImpact >= 5 branch even with a single occurrence", async () => {
    const asset = await createAsset("HIGHIMPACT");
    // Single matching action → occurrenceCount = 1 (would otherwise be baseSeverity MEDIUM),
    // but priceMovement "-20%" parses to impact 20 (>= 5) → HIGH via the OR branch.
    await createActionWithReview({
      assetId: asset.id,
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      emotionalState: "fomo",
      review: { thesisCorrect: false, score: 2, priceMovement: "-20%" },
    });

    const patterns = await recomputePatterns();
    const fomo = patterns.find((p) => p.key === "fomo_chasing");
    expect(fomo).toBeDefined();
    expect(fomo!.occurrenceCount).toBe(1);
    expect(fomo!.cumulativeImpact).toBe(20);
    expect(fomo!.severity).toBe("HIGH");
  });

  it("parses priceMovement for cumulativeImpact", async () => {
    const asset = await createAsset("ETH");
    await createActionWithReview({
      assetId: asset.id,
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      emotionalState: "fomo, excited",
      review: {
        thesisCorrect: false,
        score: 2,
        priceMovement: "-25%",
      },
    });

    const patterns = await recomputePatterns();
    const fomo = patterns.find((p) => p.key === "fomo_chasing");
    expect(fomo).toBeDefined();
    expect(fomo!.cumulativeImpact).toBe(25);
  });
});

describe("detectForReviewedAction", () => {
  it("is a thin wrapper that returns the same result as recomputePatterns", async () => {
    const asset = await createAsset("SOL");
    const { action } = await createActionWithReview({
      assetId: asset.id,
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      emotionalState: "chasing fomo",
      review: { thesisCorrect: false, score: 2 },
    });

    const fromDetect = await detectForReviewedAction(action.id);
    const fromRecompute = await recomputePatterns();

    // Both should have the same patterns with same counts
    expect(fromDetect.map((p) => p.key).sort()).toEqual(
      fromRecompute.map((p) => p.key).sort(),
    );
    expect(
      fromDetect.find((p) => p.key === "fomo_chasing")?.occurrenceCount,
    ).toBe(1);
  });
});
