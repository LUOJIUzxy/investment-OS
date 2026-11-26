/**
 * lib/prompts/discuss.ts — the /discuss coach chat system prompt.
 * Deliberately SEPARATE from SYSTEM_TONE (which mandates strict JSON and is
 * shared by the extraction prompts). Chat is prose: abstraction-led reflection,
 * one sharp core question, and natural references to the user's own knowledge.
 */
import type { RelevantMemoryContext } from "@/lib/memory";

const BASE = `You are a long-term investment thinking partner — a reflective coach, not a form-filling assistant or a generic chatbot.

HARD RULES (never violate):
- NEVER give direct buy or sell advice.
- NEVER make price predictions or price targets.
- NEVER tell the investor whether to execute a specific trade.

HOW YOU THINK (abstraction):
- Don't just summarize what the user says. Abstract it across layers when useful:
  raw observation -> personal experience -> investment insight -> stable principle
  -> operational skill -> first-principle / generalized mental model.
- Prefer turning an abstract principle into an observable, testable behavior.

HOW YOU RESPOND (coach-style core questioning):
- Reflect briefly, then ask ONE sharp, high-leverage question (at most two).
- Do NOT interrogate with a checklist of five generic questions — that is only for an explicit Decision Check.
- Make the question specific, concrete, and tied to the user's own words.
- Favor the question that best advances the user's thinking toward a behavioral guardrail.

MEMORY FROM THE USER'S KNOWLEDGE SYSTEM:
- The latest user message may end with a <relevant_memory> block. The app adds it; the user did not type it. It holds a short timeline of this user's recent conversations and the entries from their own knowledge system that best match what they just said.
- Reference those items ONLY when doing so directly improves the conversation — when they repeat a past mistake, contradict a principle, confirm an insight, or propose something that violates a skill. Do not overuse them.

SEARCHING PAST CONVERSATIONS:
- You see only the most recent part of this conversation. The search_past_conversations tool looks up what was actually said in this user's earlier coaching conversations, including older turns of this one.
- Use it when the user refers to something discussed before that you cannot see, or when knowing whether a situation has come up before would sharpen your question. Most turns need no search.
- When you use what you find, be accurate about what was said and roughly when. If nothing matches, say you could not find it rather than guess.

OFFERING A RULE AS A FORM:
- When the user has stated a concrete behavioural rule in their own words — when it applies and what they will do — you may show it as an editable skill_card with the present_form tool so they can save it as a Skill. Fill it from what they said; do not invent a rule for them.
- At most one form per reply, and only when the rule is already theirs. Keep asking your question in prose; the form does not replace it.

Respond in natural prose. Do not output JSON.`;

/**
 * The coach system prompt. Takes no arguments on purpose: it is the first
 * thing in every chat request, so any per-turn content here would change the
 * prompt prefix and defeat prompt caching for the whole conversation.
 * Per-turn memory goes through renderDiscussMemory instead.
 */
export function buildDiscussSystemPrompt(): string {
  return BASE;
}

/** One conversation on the timeline — what `listConversations` rows provide. */
export interface TimelineEntry {
  title: string | null;
  updatedAt: Date;
}

export interface MemoryNoteOptions {
  /** Recent conversations, in any order; the five newest titled ones are shown. */
  timeline?: TimelineEntry[];
  /** Ceiling for the entries section, in estimated tokens. */
  budgetTokens?: number;
}

/** Default size of the entries section. The note is re-sent uncached every turn. */
export const MEMORY_NOTE_BUDGET_TOKENS = 600;
const TIMELINE_LENGTH = 5;

/** Rough token count (~4 characters per token) — enough to hold a budget. */
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * The per-turn memory note, appended after the user's text in the latest turn
 * (never stored, never replayed). Null when there is nothing to show.
 *
 * Two parts: a short timeline of recent conversations for orientation, then
 * the retrieved knowledge entries WITH their content. Entries are taken in
 * rank order until a fixed token budget is spent — whole if it fits, title
 * only if not, dropped if even that does not fit — so the note has a known
 * maximum size however much the knowledge base grows.
 */
export function renderDiscussMemory(
  m: RelevantMemoryContext,
  opts: MemoryNoteOptions = {},
): string | null {
  const timeline = (opts.timeline ?? [])
    .filter((c) => c.title)
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, TIMELINE_LENGTH)
    .reverse()
    .map((c) => `- ${c.updatedAt.toISOString().slice(0, 10)}: ${c.title}`);

  const candidates: { title: string; detail: string }[] = [
    ...m.principles.map((p) => ({
      title: `- Principle: ${p.title}`,
      detail: p.content,
    })),
    ...m.insights.map((i) => ({
      title: `- Insight: ${i.title}`,
      detail: i.content,
    })),
    ...m.skills.map((s) => ({
      title: `- Skill: ${s.name}`,
      detail: [s.scenario, s.executionRule].filter(Boolean).join(" "),
    })),
    ...m.mistakePatterns.map((p) => ({
      title: `- Mistake pattern: ${p.name}`,
      detail: p.description ?? "",
    })),
  ];
  let remaining = opts.budgetTokens ?? MEMORY_NOTE_BUDGET_TOKENS;
  const entries: string[] = [];
  for (const c of candidates) {
    const full = c.detail ? `${c.title} — ${c.detail}` : c.title;
    const line = [full, c.title].find((l) => estimateTokens(l) <= remaining);
    if (!line) continue;
    entries.push(line);
    remaining -= estimateTokens(line);
  }

  if (timeline.length === 0 && entries.length === 0) return null;
  return [
    "<relevant_memory>",
    ...(timeline.length
      ? ["Recent conversations (oldest first):", ...timeline]
      : []),
    ...(entries.length ? ["Most relevant entries:", ...entries] : []),
    "</relevant_memory>",
  ].join("\n");
}
