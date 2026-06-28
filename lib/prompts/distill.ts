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

  const existing = existingContext.relatedInsights.length
    ? existingContext.relatedInsights.map((i) => `- ${i.title}`).join("\n")
    : "(none)";

  return `Analyze this conversation between an investor and their coach and distill it into structured investment knowledge candidates. Extract only what carries real, specific, behavior-linked signal — never generic advice.

CONVERSATION${conversation.title ? ` — "${conversation.title}"` : ""}:
${transcript || "(empty)"}

EXISTING INSIGHTS (do NOT re-propose near-duplicates of these — if the conversation matches one, leave it out):
${existing}

Respond ONLY with a JSON object in this exact shape (no prose outside the JSON; use empty arrays where nothing of value applies):
{
  "conversationSummary": "<one or two calm sentences>",
  "insights": [{ "title": "<short>", "content": "<the mental model / belief, specific & personal>", "confidence": <1-5 optional> }],
  "skills": [{ "name": "<short>", "scenario": "<when>", "executionRule": "<concrete rule>" }],
  "journals": [{ "title": "<short>", "marketView": "<optional>" }],
  "mistakePatterns": [{ "key": "<slug_case>", "name": "<short>", "description": "<behavioral>", "severity": "LOW|MEDIUM|HIGH" }],
  "actions": [{ "assetName": "<optional>", "market": "<optional>", "actionType": "<optional>", "strategyType": "<optional>" }],
  "reviews": [{ "actionId": "<optional>", "lesson": "<optional>" }],
  "suggestedLinks": [{ "sourceType": "<>", "sourceId": "<>", "targetType": "<>", "targetId": "<>", "reason": "<>" }],
  "updatesToExistingKnowledge": [{ "targetType": "INSIGHT|SKILL|PRINCIPLE|MISTAKE_PATTERN", "targetId": "<>", "updateType": "APPEND|REVISE|DEPRECATE|CONFIRM", "proposedChange": "<>", "reason": "<>" }]
}

Rules:
- Be CONSERVATIVE: a low-signal chat (greetings, small talk) returns empty arrays and a brief summary — do not fabricate candidates.
- "insights" are mental models / beliefs / cognitive upgrades — more abstract than skills; specific to what the investor actually said.
- "skills" are concrete, behavior-linked execution rules; "mistakePatterns" describe recurring BEHAVIOR (e.g. FOMO chasing), never market calls.
- Only produce "actions"/"reviews" if the investor described a real trade or reflected on a prior action; otherwise empty.
- NEVER output buy/sell instructions or price predictions. NEVER encourage gambling, leverage misuse, or impulsive trading.`;
}
