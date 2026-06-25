import type { ActionForAI, ReviewForAI } from "@/lib/ai/provider";

/**
 * Builds the user-turn prompt for suggestPatterns.
 * Returns strict JSON matching PatternSuggestionsSchema.
 *
 * Rules:
 * - Pattern names describe behavioral tendencies, never market calls.
 * - No buy/sell/price-prediction language.
 * - Keys must be slug-cased (lowercase, underscores only).
 */
export function buildPatternsPrompt(
  cases: { action: ActionForAI; review: ReviewForAI }[],
): string {
  const caseSummaries = cases
    .map((c, i) => {
      const a = c.action;
      const r = c.review;
      const lines = [
        `Case ${i + 1} (actionId: ${a.id ?? "unknown"}):`,
        a.assetName ? `  Asset: ${a.assetName}` : null,
        a.market ? `  Market: ${a.market}` : null,
        a.actionType ? `  Action type: ${a.actionType}` : null,
        a.strategyType ? `  Strategy: ${a.strategyType}` : null,
        a.emotionalState
          ? `  Emotional state at entry: ${a.emotionalState}`
          : null,
        a.reason ? `  Reason: ${a.reason}` : null,
        a.marketContext ? `  Market context: ${a.marketContext}` : null,
        a.confidence != null
          ? `  Confidence at entry: ${a.confidence}/5`
          : null,
        a.stopLoss ? `  Stop loss defined: ${a.stopLoss}` : null,
        r.thesisCorrect != null ? `  Thesis correct: ${r.thesisCorrect}` : null,
        r.score != null ? `  Review score: ${r.score}/10` : null,
        r.whatWentWrong ? `  What went wrong: ${r.whatWentWrong}` : null,
        r.behavioralMistakes
          ? `  Behavioral mistakes: ${r.behavioralMistakes}`
          : null,
        r.lesson ? `  Lesson: ${r.lesson}` : null,
      ]
        .filter(Boolean)
        .join("\n");
      return lines;
    })
    .join("\n\n");

  return `You are analyzing a set of reviewed investment decisions that went poorly. Your job is to identify BEHAVIORAL patterns — habitual decision-making errors — that are NOT already captured by these existing pattern keys:
fomo_chasing, averaging_down_losers, ignoring_stop_loss, overconfidence_after_wins, revenge_trading, chasing_momentum

Look for novel behavioral tendencies across the cases. Do NOT suggest patterns that duplicate the seeded keys above.

REVIEWED CASES:
${caseSummaries}

Respond ONLY with a JSON array in this exact shape (no prose outside the JSON):
[
  {
    "key": "<slug_cased_unique_key>",
    "name": "<short behavioral pattern name>",
    "description": "<1-2 sentence behavioral description>",
    "severity": "LOW" | "MEDIUM" | "HIGH",
    "relatedActionIds": ["<actionId from cases above>", "..."]
  }
]

Rules:
- key: lowercase letters, digits, underscores only (slug-cased). Must be unique and must NOT match any seeded key.
- name: short (3-6 words), describes a behavioral tendency. No market calls, no buy/sell language.
- description: 1-2 sentences. Describe the decision-making error, not the market outcome.
- severity: "LOW", "MEDIUM", or "HIGH" based on how destructive the pattern tends to be.
- relatedActionIds: list of actionId strings from the cases that exhibit this pattern.
- Return an EMPTY array [] if no novel patterns are found — do not force patterns.
- NEVER use buy/sell/price-prediction language. Patterns describe behavior, not market calls.`;
}
