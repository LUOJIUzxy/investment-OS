import type { JournalForAI } from "@/lib/ai/provider";

/**
 * Builds the user-turn prompt for summarizeJournal.
 * Returns strict JSON matching { themes, linkedSkillSuggestions }.
 */
export function buildJournalPrompt(entry: JournalForAI): string {
  const fields = [
    entry.marketView ? `Market view: ${entry.marketView}` : null,
    entry.macroThoughts ? `Macro thoughts: ${entry.macroThoughts}` : null,
    entry.sectorThoughts ? `Sector thoughts: ${entry.sectorThoughts}` : null,
    entry.newIdeas ? `New ideas: ${entry.newIdeas}` : null,
    entry.mistakesThisWeek
      ? `Mistakes this week: ${entry.mistakesThisWeek}`
      : null,
    entry.lessonsThisWeek
      ? `Lessons this week: ${entry.lessonsThisWeek}`
      : null,
  ]
    .filter(Boolean)
    .join("\n");

  return `You are reviewing a weekly investment journal entry. Extract the key themes from the investor's observations and derive specific, actionable skill-building suggestions from their mistakes and lessons.

JOURNAL ENTRY — "${entry.title}":
${fields || "(no details provided beyond the title)"}

Respond ONLY with a JSON object in this exact shape (no prose outside the JSON):
{
  "themes": ["<short phrase 1>", "<short phrase 2>", "..."],
  "linkedSkillSuggestions": ["<specific skill idea derived from a mistake or lesson>", "..."]
}

Rules:
- themes: 1–5 short phrases (5–8 words max each) summarising the investor's market and macro observations. Derive from marketView, macroThoughts, sectorThoughts, newIdeas. Deduplicate overlapping ideas. Do NOT include generic statements.
- linkedSkillSuggestions: specific, calm, actionable skill ideas phrased as disciplines to build (e.g. "Define entry rules before a breakout trade"). Derived ONLY from mistakesThisWeek and lessonsThisWeek. Empty array if neither is provided.
- NEVER use buy/sell language or price predictions.
- NEVER output generic platitudes ("stay disciplined", "manage risk", etc.) — make every item specific to what was written.`;
}
