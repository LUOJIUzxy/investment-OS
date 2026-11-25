/**
 * lib/ai/historyWindow.ts — bound the chat history sent to the model without
 * breaking prompt caching.
 *
 * Prompt caches match on the exact prefix of the request. A sliding window
 * (`slice(-N)`) drops one more old message every turn, so the prefix changes
 * every turn and nothing is ever read back. Dropping a whole batch at once
 * keeps the first message fixed for `batchSize` appended messages: one cache
 * miss per batch instead of one per turn.
 *
 * Stateless by design — the stored conversation stays append-only and the
 * window start is derived from its length alone.
 */
export interface WindowTurn {
  role: "user" | "assistant";
  content: string;
}

export interface WindowOptions {
  /** Largest number of messages ever sent. */
  maxMessages: number;
  /** How many old messages are dropped each time the window overflows. */
  batchSize: number;
}

export function pruneInBatches<T extends WindowTurn>(
  turns: T[],
  { maxMessages, batchSize }: WindowOptions,
): T[] {
  if (turns.length <= maxMessages) return turns;
  let start = Math.ceil((turns.length - maxMessages) / batchSize) * batchSize;
  // The API requires the first message to be a user turn. Two user turns in a
  // row (a failed reply) can put an assistant turn on the batch boundary.
  while (start < turns.length && turns[start].role !== "user") start++;
  return turns.slice(start);
}
