import type { ActionInputT, ReviewInputT, SkillDraftT } from "@/lib/types";

/**
 * Builds the user-turn prompt for extractSkill.
 * Returns strict JSON matching SkillDraftT shape + optional evolutionNotes.
 */
export function buildExtractSkillPrompt(
  action: Partial<ActionInputT>,
  review: ReviewInputT | null,
): string {
  return `You are extracting a reusable investment skill from an action and its review. Create a specific, concrete skill — never output generic advice like "don't be greedy."

ACTION:
${JSON.stringify(action, null, 2)}

REVIEW:
${JSON.stringify(review, null, 2)}

Respond ONLY with a JSON object in this exact shape (no prose outside the JSON):
{
  "name": "<Market> <strategyType> <short specific description>",
  "market": "${action.market ?? "OTHER"}",
  "strategyType": "${action.strategyType ?? "OTHER"}",
  "scenario": "<specific market scenario or setup that triggered this trade>",
  "triggerConditions": "<what signals or emotional state preceded the action>",
  "negativeExample": "<what specifically went wrong in this case>",
  "executionRule": "<one concrete, actionable rule derived from this lesson>",
  "riskWarning": "<specific risk this scenario carries>",
  "invalidationCondition": "<what would mean this skill no longer applies>",
  "relatedCaseIds": [],
  "evolutionNotes": "<optional note on how to refine this skill over time>"
}

Rules:
- name must be specific and reference the market + strategy context (e.g., "A_SHARES SHORT_TERM_SENTIMENT entry discipline on climax days")
- executionRule must be a concrete rule (e.g., "Only allow a trial position of max 1% unless stop-loss is pre-defined and exit criteria are written down")
- market must exactly match: ${action.market ?? "OTHER"}
- Never use generic phrases like "don't be greedy" or "be patient"`;
}
