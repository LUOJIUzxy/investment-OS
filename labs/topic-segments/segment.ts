/**
 * labs/topic-segments/segment.ts — cut a stored conversation where the topic
 * changes, without calling a model.
 *
 * The rule is E2Mem's (arXiv 2612.05645, section 3.1 and appendix A), as far
 * as the paper states it: embed each user turn, take the cosine similarity of
 * each user turn with the next, and cut where it drops below a threshold. The
 * threshold is not fixed. It is searched upward over a small grid and the
 * first value that produces a cut is used, so only the sharpest drops in view
 * are cut. User turns are taken a window at a time; what follows the last cut
 * in a window carries into the next.
 *
 * In the paper only user turns are embedded. On short chat turns that cuts
 * far too often (see the README), so there is a second unit, "exchange",
 * which embeds each user turn together with the replies around it. Either
 * way a reply stays in the segment of the user turn it answers.
 */
import { estimateTokens } from "../shared/agent";

export interface Turn {
  id: string;
  role: "user" | "assistant";
  content: string;
}

export interface Segment {
  /** Index of the first and last turn in the conversation, both inclusive. */
  start: number;
  end: number;
  turns: Turn[];
}

/** One embedding per text, in order. */
export type Embed = (texts: string[]) => Promise<number[][]>;

/** The thresholds tried, lowest first: 0.20 to 0.50 in steps of 0.05. */
export const THRESHOLDS = [0.2, 0.25, 0.3, 0.35, 0.4, 0.45, 0.5];

/**
 * What is embedded for each user turn.
 *  - "user": the user turn alone. This is the paper's rule.
 *  - "exchange": the user turn with the reply before it and the reply after
 *    it. A short answer such as "Sell it." says little on its own; the
 *    question it answers carries the topic.
 */
export type Unit = "user" | "exchange";

export interface SegmentOptions {
  unit?: Unit;
  /**
   * User-side tokens to collect before looking for cuts. The paper has such a
   * budget and does not give its value; 256 is this lab's choice.
   */
  budgetTokens?: number;
  thresholds?: number[];
}

export function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa === 0 || bb === 0 ? 0 : dot / Math.sqrt(aa * bb);
}

/** The text to embed for each user turn, in order. */
export function turnTexts(turns: Turn[], unit: Unit = "user"): string[] {
  const texts: string[] = [];
  turns.forEach((turn, i) => {
    if (turn.role !== "user") return;
    if (unit === "user") {
      texts.push(turn.content);
      return;
    }
    const before = turns[i - 1]?.role === "assistant" ? [turns[i - 1].content] : [];
    const after = turns[i + 1]?.role === "assistant" ? [turns[i + 1].content] : [];
    texts.push([...before, turn.content, ...after].join("\n"));
  });
  return texts;
}

/** `result[i]` is how similar user turn i is to user turn i + 1. */
export async function userTurnSimilarities(turns: Turn[], embed: Embed, unit: Unit = "user"): Promise<number[]> {
  const texts = turnTexts(turns, unit);
  if (texts.length < 2) return [];
  const vectors = await embed(texts);
  return vectors.slice(1).map((v, i) => cosine(vectors[i], v));
}

/** The lowest threshold with at least one similarity below it, or null. */
export function chooseThreshold(sims: number[], thresholds = THRESHOLDS): number | null {
  for (const tau of thresholds) {
    if (sims.some((s) => s < tau)) return tau;
  }
  return null;
}

/**
 * Segment from similarities that are already known. `sims[i]` is the
 * similarity of user turn i to user turn i + 1, as `userTurnSimilarities`
 * returns them.
 */
export function segmentBySimilarity(
  turns: Turn[],
  sims: number[],
  { budgetTokens = 256, thresholds = THRESHOLDS }: Omit<SegmentOptions, "unit"> = {},
): Segment[] {
  // Position in `turns` of each user turn.
  const userAt = turns.flatMap((t, i) => (t.role === "user" ? [i] : []));
  if (turns.length === 0) return [];
  const expected = Math.max(0, userAt.length - 1);
  if (sims.length !== expected) {
    throw new Error(`Expected ${expected} similarities for ${userAt.length} user turns, got ${sims.length}`);
  }

  // User turns (by their order among user turns) that start a new segment.
  const starts: number[] = [];
  const cutsIn = (from: number, to: number): number[] => {
    const tau = chooseThreshold(sims.slice(from, to), thresholds);
    if (tau === null) return [];
    const found: number[] = [];
    for (let gap = from; gap < to; gap++) if (sims[gap] < tau) found.push(gap + 1);
    return found;
  };

  let windowStart = 0;
  let tokens = 0;
  for (let u = 0; u < userAt.length; u++) {
    tokens += estimateTokens(turns[userAt[u]].content);
    const last = u === userAt.length - 1;
    if (tokens <= budgetTokens && !last) continue;
    const cuts = cutsIn(windowStart, u);
    if (cuts.length === 0) continue;
    starts.push(...cuts);
    // What follows the last cut may still be going on: it opens the next window.
    windowStart = cuts[cuts.length - 1];
    tokens = 0;
    for (let k = windowStart; k <= u; k++) tokens += estimateTokens(turns[userAt[k]].content);
  }

  const firstIndexes = [0, ...starts.map((u) => userAt[u])];
  return firstIndexes.map((start, i) => {
    const end = (firstIndexes[i + 1] ?? turns.length) - 1;
    return { start, end, turns: turns.slice(start, end + 1) };
  });
}

export async function segmentConversation(
  turns: Turn[],
  embed: Embed,
  options?: SegmentOptions,
): Promise<Segment[]> {
  return segmentBySimilarity(turns, await userTurnSimilarities(turns, embed, options?.unit), options);
}

/** A segment as text for a model to read. */
export function renderSegment(segment: Segment): string {
  return segment.turns.map((t) => `${t.role === "user" ? "user" : "coach"}: ${t.content}`).join("\n");
}
