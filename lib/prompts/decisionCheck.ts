import type { DecisionInputT } from "@/lib/types";
import type { DecisionContext } from "@/lib/ai/provider";

/**
 * Builds the user-turn prompt for decisionCheck.
 * Returns strict JSON matching DecisionReport shape.
 */
export function buildDecisionCheckPrompt(
  input: DecisionInputT,
  context: DecisionContext,
): string {
  return `You are performing a pre-trade decision check. Evaluate the quality of thinking, flag risks, and give a traffic light judgment.

DECISION INPUT:
${JSON.stringify(input, null, 2)}

CONTEXT (pre-fetched similar cases and patterns):
- Similar past actions: ${context.similarActions.length} found
- Relevant skills: ${context.relevantSkills.length} found
- Past failures matching this pattern: ${context.pastFailures.length} found
${context.pastFailures.length > 0 ? `- Failure IDs: ${context.pastFailures.map((f) => f.action?.id ?? "unknown").join(", ")}` : ""}

Respond ONLY with a JSON object in this exact shape (no prose outside the JSON):
{
  "summary": "<2-3 sentence coaching summary of this decision>",
  "similarCaseIds": [],
  "relevantSkillIds": [],
  "matchedPatternIds": [${context.pastFailures.map((f) => `"${f.action?.id ?? ""}"`).join(", ")}],
  "riskFlags": ["<risk flag 1>", "..."],
  "missingAssumptions": ["<missing field 1>", "..."],
  "suggestedQuestions": ["<coaching question about missing assumption>", "..."],
  "rationalityScore": <integer 1-10>,
  "classification": "<PLANNED|EMOTIONAL|UNCLEAR>",
  "trafficLight": "<GREEN|YELLOW|RED>",
  "recommendation": "<PROCEED_WITH_PLAN|REDUCE_POSITION|WAIT|CLARIFY_THESIS|AVOID_IMPULSIVE_ACTION>"
}

Traffic light rules:
- RED: past failures exist OR (emotional state matches fomo/revenge/panic/greed/excited AND no stop-loss defined)
- YELLOW: missing assumptions (no thesis, stopLoss, invalidation, exitPlan, or positionSize) and no RED triggers
- GREEN: all key assumptions present AND no emotional flags AND no past failures

rationalityScore: integer from 1 to 10. Deduct 1.5 per missing assumption, 2 per emotional flag. Clamp to [1, 10].

classification: EMOTIONAL if emotional state matches fomo/revenge/panic/greed/excited; PLANNED if no missing fields and no emotional flags; UNCLEAR otherwise.

recommendation: RED→AVOID_IMPULSIVE_ACTION (or REDUCE_POSITION if positionSize is provided); YELLOW→CLARIFY_THESIS or WAIT; GREEN→PROCEED_WITH_PLAN.`;
}
