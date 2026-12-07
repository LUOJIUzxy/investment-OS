/**
 * labs/topic-segments/search.ts — three things a search over stored
 * conversations can hand back for a match, and a comparison of them.
 *
 *  - message snippets: the text around the match in the one message that
 *    matched. This is what the app's `search_past_conversations` tool returns
 *    today (`searchMessages` in lib/storage/conversations.ts); the rule is
 *    copied here so the lab stays separate from the app.
 *  - topic segments: the whole exchange the matching message belongs to.
 *  - whole conversations: every conversation with a match, in full.
 */
import { estimateTokens } from "../shared/agent";
import { renderSegment, type Segment, type Turn } from "./segment";

export interface StoredConversation {
  id: string;
  title: string;
  turns: Turn[];
}

export interface SegmentedConversation extends StoredConversation {
  segments: Segment[];
}

export interface SearchResult {
  /** How many things matched before the cap. */
  total: number;
  texts: string[];
}

const SNIPPET_CONTEXT = 120;
const MAX_SNIPPETS = 8;
const MAX_SEGMENTS = 3;

function compile(pattern: string): RegExp {
  try {
    return new RegExp(pattern, "i");
  } catch {
    return new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  }
}

export function searchSnippets(conversations: StoredConversation[], pattern: string): SearchResult {
  const regex = compile(pattern);
  const texts: string[] = [];
  let total = 0;
  for (const conversation of conversations) {
    for (const turn of conversation.turns) {
      const hit = regex.exec(turn.content);
      if (!hit) continue;
      total++;
      if (texts.length >= MAX_SNIPPETS) continue;
      const start = Math.max(0, hit.index - SNIPPET_CONTEXT);
      const end = Math.min(turn.content.length, hit.index + hit[0].length + SNIPPET_CONTEXT);
      const text = turn.content.slice(start, end).replace(/\s+/g, " ").trim();
      texts.push(`${start > 0 ? "…" : ""}${text}${end < turn.content.length ? "…" : ""}`);
    }
  }
  return { total, texts };
}

export function searchSegments(conversations: SegmentedConversation[], pattern: string): SearchResult {
  const regex = compile(pattern);
  const texts: string[] = [];
  let total = 0;
  for (const conversation of conversations) {
    for (const segment of conversation.segments) {
      if (!segment.turns.some((turn) => regex.test(turn.content))) continue;
      total++;
      if (texts.length < MAX_SEGMENTS) texts.push(renderSegment(segment));
    }
  }
  return { total, texts };
}

export function searchConversations(conversations: StoredConversation[], pattern: string): SearchResult {
  const regex = compile(pattern);
  const matching = conversations.filter((c) => c.turns.some((turn) => regex.test(turn.content)));
  return {
    total: matching.length,
    texts: matching.map((c) => renderSegment({ start: 0, end: c.turns.length - 1, turns: c.turns })),
  };
}

export interface BoundaryScore {
  /** The user turns the segmentation starts a new segment at. */
  cuts: string[];
  correct: number;
  precision: number;
  recall: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Compare where a segmentation cut with the topic changes marked by hand. */
export function boundaryScore(segments: Segment[], trueStarts: string[]): BoundaryScore {
  const cuts = segments.slice(1).map((s) => s.turns[0].id);
  const correct = cuts.filter((id) => trueStarts.includes(id)).length;
  return {
    cuts,
    correct,
    precision: cuts.length === 0 ? 1 : round(correct / cuts.length),
    recall: trueStarts.length === 0 ? 1 : round(correct / trueStarts.length),
  };
}

export interface MethodResult {
  method: string;
  /** Questions whose answer is somewhere in what the search returned. */
  answerable: number;
  questions: number;
  missed: string[];
  /** Estimated tokens returned per question, at four characters each. */
  averageTokens: number;
}

export function compare(
  conversations: SegmentedConversation[],
  questions: { ask: string; pattern: string; answer: string }[],
): MethodResult[] {
  const methods: [string, (pattern: string) => SearchResult][] = [
    ["message snippets", (p) => searchSnippets(conversations, p)],
    ["topic segments", (p) => searchSegments(conversations, p)],
    ["whole conversations", (p) => searchConversations(conversations, p)],
  ];
  return methods.map(([method, search]) => {
    const missed: string[] = [];
    let tokens = 0;
    for (const q of questions) {
      const { texts } = search(q.pattern);
      tokens += estimateTokens(texts.join("\n\n"));
      if (!texts.some((t) => t.includes(q.answer))) missed.push(q.ask);
    }
    return {
      method,
      answerable: questions.length - missed.length,
      questions: questions.length,
      missed,
      averageTokens: Math.round(tokens / questions.length),
    };
  });
}
