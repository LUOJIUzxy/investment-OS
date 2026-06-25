import type { InvestmentAction, InvestmentReview, Asset } from "@prisma/client";

// ── Types ─────────────────────────────────────────────────────────────────────

export type ActionWithReviewAndAsset = InvestmentAction & {
  review: InvestmentReview | null;
  asset: Asset;
};

export interface RuleContext {
  action: ActionWithReviewAndAsset;
  review: InvestmentReview;
  /** Same-asset actions that occurred BEFORE this action, each with their review + asset */
  priorActions: ActionWithReviewAndAsset[];
}

export interface PatternRule {
  key: string;
  name: string;
  description: string;
  baseSeverity: "LOW" | "MEDIUM" | "HIGH";
  matches(ctx: RuleContext): boolean;
  /**
   * Returns an estimated loss magnitude for this occurrence.
   * Parses a leading number from review.priceMovement (e.g. "-15%" → 15, "+5%" → 5)
   * when present; otherwise returns a fixed weight of 1.
   */
  impact(ctx: RuleContext): number;
}

// ── Shared helpers ────────────────────────────────────────────────────────────

function textMatches(
  text: string | null | undefined,
  pattern: RegExp,
): boolean {
  if (!text) return false;
  return pattern.test(text);
}

function anyTextMatches(
  fields: (string | null | undefined)[],
  pattern: RegExp,
): boolean {
  return fields.some((f) => textMatches(f, pattern));
}

/**
 * Parses an impact magnitude from a priceMovement string.
 * Prefers a percentage value ("-15%" → 15, "+5.5%" → 5.5), else falls back to
 * the first number found ("Q3 2026" would give 3 with the old regex; now the
 * percentage-first approach avoids that). Returns the absolute value.
 * Returns 1 if no number is found (fixed weight).
 */
export function parseImpact(priceMovement: string | null | undefined): number {
  if (!priceMovement) return 1;
  // 1. Prefer a percent value (e.g. "-15%", "+5.5%", "20%")
  const pctMatch = priceMovement.match(/-?\d+(?:\.\d+)?\s*%/);
  if (pctMatch) {
    return Math.abs(parseFloat(pctMatch[0]));
  }
  // 2. Fall back to the first signed/unsigned number
  const numMatch = priceMovement.match(/-?\d+(?:\.\d+)?/);
  if (numMatch) {
    return Math.abs(parseFloat(numMatch[0]));
  }
  return 1;
}

function isLosingReview(review: InvestmentReview): boolean {
  return (
    review.thesisCorrect === false ||
    (review.score !== null && review.score !== undefined && review.score <= 4)
  );
}

// ── Rule Implementations ──────────────────────────────────────────────────────

const fomoChasing: PatternRule = {
  key: "fomo_chasing",
  name: "FOMO Chasing",
  description:
    "Entered a short-term position driven by emotional fear-of-missing-out rather than a rational thesis; thesis proved incorrect.",
  baseSeverity: "MEDIUM",

  matches({ action, review }) {
    const hasEmotionalTrigger = anyTextMatches(
      [action.emotionalState],
      /fomo|chas|excited/i,
    );
    const isShortTerm = action.strategyType === "SHORT_TERM_SENTIMENT";
    const thesisFailed = review.thesisCorrect === false;
    return hasEmotionalTrigger && isShortTerm && thesisFailed;
  },

  impact({ review }) {
    return parseImpact(review.priceMovement);
  },
};

const averagingDownLosers: PatternRule = {
  key: "averaging_down_losers",
  name: "Averaging Down Losers",
  description:
    "Added to a losing position at a lower price when the prior entry was already losing, compounding losses instead of cutting them.",
  baseSeverity: "HIGH",

  matches({ action, review, priorActions }) {
    if (action.actionType !== "BUY") return false;
    if (!isLosingReview(review)) return false;
    if (action.entryPrice === null || action.entryPrice === undefined)
      return false;

    // Look for a prior BUY on the same asset with a HIGHER entry price (falling price)
    const hasPriorHigherBuy = priorActions.some(
      (prior) =>
        prior.actionType === "BUY" &&
        prior.entryPrice !== null &&
        prior.entryPrice !== undefined &&
        prior.entryPrice > (action.entryPrice as number),
    );

    return hasPriorHigherBuy;
  },

  impact({ review }) {
    return parseImpact(review.priceMovement);
  },
};

const ignoringStopLoss: PatternRule = {
  key: "ignoring_stop_loss",
  name: "Ignoring Stop Loss",
  description:
    "Had a defined stop loss but evidence in the review indicates it was not honored, resulting in larger-than-planned losses.",
  baseSeverity: "HIGH",

  matches({ action, review }) {
    const hasStopLoss = !!action.stopLoss;
    if (!hasStopLoss) return false;

    const evidenceOfIgnoring = anyTextMatches(
      [review.whatWentWrong, review.behavioralMistakes],
      /stop|held|hold past|ignored/i,
    );
    return evidenceOfIgnoring;
  },

  impact({ review }) {
    return parseImpact(review.priceMovement);
  },
};

const overconfidenceAfterWins: PatternRule = {
  key: "overconfidence_after_wins",
  name: "Overconfidence After Wins",
  description:
    "Entered with high conviction but the outcome was poor, suggesting overconfidence distorted risk assessment.",
  baseSeverity: "MEDIUM",

  matches({ action, review }) {
    const highConfidence =
      action.confidence !== null &&
      action.confidence !== undefined &&
      action.confidence >= 4;
    const poorResult =
      review.score !== null && review.score !== undefined && review.score <= 4;
    return highConfidence && poorResult;
  },

  impact({ review }) {
    return parseImpact(review.priceMovement);
  },
};

const revengeTrading: PatternRule = {
  key: "revenge_trading",
  name: "Revenge Trading",
  description:
    "Entered a position driven by anger or frustration (typically after a loss on the same asset), bypassing rational analysis.",
  baseSeverity: "HIGH",

  matches({ action, review: _review, priorActions }) {
    const hasRevengeEmotion = anyTextMatches(
      [action.emotionalState],
      /revenge|angry|frustrat/i,
    );
    if (!hasRevengeEmotion) return false;

    // Must have a prior losing action on the same asset/strategy
    const hasPriorLoss = priorActions.some(
      (prior) =>
        prior.review !== null &&
        prior.review !== undefined &&
        isLosingReview(prior.review),
    );
    return hasPriorLoss;
  },

  impact({ review }) {
    return parseImpact(review.priceMovement);
  },
};

const chasingMomentum: PatternRule = {
  key: "chasing_momentum",
  name: "Chasing Momentum",
  description:
    "Bought into short-term momentum signals (breakout, high volume, climax move) without a sound thesis; momentum reversed.",
  baseSeverity: "MEDIUM",

  matches({ action, review }) {
    const isShortTermBuy =
      action.strategyType === "SHORT_TERM_SENTIMENT" &&
      action.actionType === "BUY";
    if (!isShortTermBuy) return false;

    const hasMomentumContext = anyTextMatches(
      [action.marketContext],
      /breakout|high.?volume|momentum|climax/i,
    );
    const thesisFailed = review.thesisCorrect === false;

    return hasMomentumContext && thesisFailed;
  },

  impact({ review }) {
    return parseImpact(review.priceMovement);
  },
};

// ── Registry ──────────────────────────────────────────────────────────────────

export const RULES: PatternRule[] = [
  fomoChasing,
  averagingDownLosers,
  ignoringStopLoss,
  overconfidenceAfterWins,
  revengeTrading,
  chasingMomentum,
];
