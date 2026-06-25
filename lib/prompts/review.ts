import type { ActionInputT, ReviewInputT } from "@/lib/types";

/**
 * Builds the user-turn prompt for reviewAction.
 * Returns strict JSON: { mismatches: string[]; insights: string[]; suggestedLesson: string }
 */
export function buildReviewPrompt(
  action: Partial<ActionInputT>,
  review: ReviewInputT,
): string {
  return `You are reviewing an investment action against its actual outcome. Identify mismatches between expectations and reality, extract insights, and suggest a lesson.

ACTION (what was planned):
${JSON.stringify(action, null, 2)}

REVIEW (what actually happened):
${JSON.stringify(review, null, 2)}

Respond ONLY with a JSON object in this exact shape (no prose outside the JSON):
{
  "mismatches": ["<mismatch 1>", "..."],
  "insights": ["<insight 1>", "..."],
  "suggestedLesson": "<one concrete, actionable lesson to remember>"
}

Rules for mismatches — include an item for each of the following that applies:
- If thesisCorrect is false: note "thesis did not hold"
- If expectedOutcome is set and score <= 4: note "outcome fell short of expectation"
- If confidence >= 4 and score <= 4: note "high confidence but poor result (possible overconfidence)"
- If stopLoss is missing or null: note "no stop-loss was defined before entry"

insights: extract from whatWentRight, whatWentWrong, externalFactors, behavioralMistakes.
suggestedLesson: must be non-empty — either the lesson field if set, or derived from the strongest mismatch.`;
}
