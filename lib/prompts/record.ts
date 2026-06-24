import type { ActionInputT } from "@/lib/types";

/**
 * Builds the user-turn prompt for completeRecord.
 * Instructs the model to return strict JSON:
 * { followUpQuestions: string[]; summary: string }
 */
export function buildRecordPrompt(input: Partial<ActionInputT>): string {
  return `You are reviewing a partially filled investment action record. Identify what important fields are missing and return coaching questions to fill the gaps.

CURRENT RECORD:
${JSON.stringify(input, null, 2)}

IMPORTANT FIELDS (flag as missing if absent or null):
- reason: why are you making this move?
- emotionalState: how are you feeling right now?
- stopLoss: what is your maximum acceptable loss?
- expectedOutcome: what do you expect to happen?
- takeProfit: where will you take profit?
- confidence: how confident are you? (1-5)
- positionSize: how large is this position relative to your portfolio?
- thesis: what is the core investment thesis?
- invalidation: what would invalidate your thesis?

Respond ONLY with a JSON object in this exact shape (no prose outside the JSON):
{
  "followUpQuestions": ["<question about missing field 1>", "..."],
  "summary": "<one-sentence summary of the action as currently described>"
}

Rules:
- For each missing important field, add a specific coaching question.
- For stopLoss specifically, ask something like "What is your stop-loss level or invalidation condition?"
- summary should be non-empty even with partial data.
- Return at minimum 1 followUpQuestion if any important field is missing.`;
}
