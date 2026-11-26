import type { ConversationForAI, DistillContext } from "@/lib/ai/provider";

/**
 * Builds the user-turn prompt for distillConversation. Returns strict JSON
 * matching KnowledgeDistillationResult. SYSTEM_TONE (calm coach, no buy/sell,
 * no price prediction) is applied centrally by callClaude — not re-embedded here.
 */
export function buildDistillPrompt(
  conversation: ConversationForAI,
  existingContext: DistillContext,
): string {
  const transcript = conversation.messages
    .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
    .map((m) => `${m.role === "USER" ? "Investor" : "Coach"}: ${m.content}`)
    .join("\n");

  const relatedInsights = existingContext.relatedInsights ?? [];
  const relatedPrinciples = existingContext.relatedPrinciples ?? [];

  const existingInsightsBlock = relatedInsights.length
    ? relatedInsights
        .map((i) => `- [INSIGHT ${i.id}] ${i.title}: ${i.content}`)
        .join("\n")
    : "(none)";

  const existingPrinciplesBlock = relatedPrinciples.length
    ? relatedPrinciples
        .map((p) => `- [PRINCIPLE ${p.id}] ${p.title}: ${p.content}`)
        .join("\n")
    : "(none)";

  return `Analyze this conversation between an investor and their coach and distill it into structured investment knowledge candidates. Extract only what carries real, specific, behavior-linked signal — never generic advice.

CONVERSATION${conversation.title ? ` — "${conversation.title}"` : ""}:
${transcript || "(empty)"}

When the conversation refines, extends, confirms, or contradicts one of the EXISTING knowledge items below, DO NOT create a duplicate — instead emit an entry in "updatesToExistingKnowledge" with that item's targetId, targetType, and targetTitle (its current title/name, so the reviewer sees which item is affected), an updateType of APPEND (add nuance), REVISE (restate), CONFIRM (the user reaffirmed it), or DEPRECATE (it is now wrong/outdated), a concise proposedChange, a reason, and a confidenceScore 0-100.

EXISTING INSIGHTS:
${existingInsightsBlock}
EXISTING PRINCIPLES:
${existingPrinciplesBlock}

Respond ONLY with a JSON object in this exact shape (no prose outside the JSON; use empty arrays where nothing of value applies):
{
  "conversationSummary": "<one or two calm sentences>",
  "insights": [{ "title": "<short>", "content": "<the mental model / belief, specific & personal>", "confidence": <1-5 optional>, "evidence": "<the Investor's own sentence that shows this, copied word for word>" }],
  "skills": [{ "name": "<short>", "scenario": "<when>", "executionRule": "<concrete rule>" }],
  "journals": [{ "title": "<short>", "marketView": "<optional>" }],
  "mistakePatterns": [{ "key": "<slug_case>", "name": "<short>", "description": "<behavioral>", "severity": "LOW|MEDIUM|HIGH" }],
  "actions": [{ "assetName": "<optional>", "market": "<optional>", "actionType": "<optional>", "strategyType": "<optional>" }],
  "reviews": [{ "actionId": "<optional>", "lesson": "<optional>" }],
  "suggestedLinks": [{ "sourceType": "<>", "sourceId": "<>", "targetType": "<>", "targetId": "<>", "reason": "<>" }],
  "updatesToExistingKnowledge": [{ "targetType": "INSIGHT|SKILL|PRINCIPLE|MISTAKE_PATTERN", "targetId": "<>", "updateType": "APPEND|REVISE|DEPRECATE|CONFIRM", "proposedChange": "<>", "reason": "<>", "evidence": "<the Investor's own sentence that shows this, copied word for word>" }]
}

Rules:
- Every insight and every update needs an "evidence" quote — one sentence or phrase the Investor (not the Coach) actually wrote, copied word for word with no paraphrasing, trimming inside it, or ellipsis. The app looks the quote up in the conversation and will not let an item be saved if it is not there. If you cannot quote the Investor for an item, leave that item out.
- Be CONSERVATIVE: a low-signal chat (greetings, small talk) returns empty arrays and a brief summary — do not fabricate candidates.
- "insights" are mental models / beliefs / cognitive upgrades — more abstract than skills; specific to what the investor actually said.
- "skills" are concrete, behavior-linked execution rules; "mistakePatterns" describe recurring BEHAVIOR (e.g. FOMO chasing), never market calls.
- Only produce "actions"/"reviews" if the investor described a real trade or reflected on a prior action; otherwise empty.
- NEVER output buy/sell instructions or price predictions. NEVER encourage gambling, leverage misuse, or impulsive trading.`;
}
