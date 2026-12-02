/**
 * labs/event-cursor/poller.ts — wake an agent only when something new arrived.
 *
 * A script polls a source, keeps the last cursor on disk, and starts a turn
 * only for events it has not delivered before. The shapes follow the poll mode
 * of the MCP Events extension (`events/poll`): the source owns the cursor and
 * the client stores it and hands it back unchanged.
 *
 * The cursor is saved after the turn, not before. A turn that fails or a
 * process that dies mid-turn leaves the old cursor on disk, so the same events
 * come back on the next poll: at-least-once. The turn has to tolerate seeing
 * an event twice.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";

export interface FeedEvent {
  eventId: string;
  name: string;
  timestamp: string;
  data: unknown;
}

/** One answer from a source. Field names are those of an `events/poll` result. */
export interface PollResult {
  events: FeedEvent[];
  /** Opaque position to send next time. */
  cursor: string | null;
  /** The source could not serve from the cursor it was given: events were skipped. */
  truncated?: boolean;
  /** More events are waiting; poll again now instead of sleeping. */
  hasMore?: boolean;
  /** The source's suggestion for how long to wait before the next poll. */
  nextPollMs?: number;
}

/** A null cursor means "start from now": no events, and a fresh cursor back. */
export type Source = (cursor: string | null) => PollResult | Promise<PollResult>;

/** What one turn is started with. */
export interface Delivery {
  events: FeedEvent[];
  /** True when events were missed and cannot be replayed. */
  gap: boolean;
}

export interface PollOptions {
  source: Source;
  /** Where the cursor lives between runs. */
  statePath: string;
  /** Start a turn. Throwing leaves the cursor where it was. */
  onEvents(delivery: Delivery): void | Promise<void>;
  /** Upper bound on back-to-back polls while the source reports `hasMore`. */
  maxBatches?: number;
}

export interface PollOutcome {
  turns: number;
  delivered: number;
  duplicates: number;
  gap: boolean;
  nextPollMs?: number;
}

interface State {
  cursor: string | null;
  /** Ids of recently delivered events, for dropping repeats. */
  seen: string[];
}

/** How many delivered ids to remember. A repeat older than this gets through. */
const SEEN_LIMIT = 500;

function loadState(statePath: string): State {
  if (!existsSync(statePath)) return { cursor: null, seen: [] };
  return JSON.parse(readFileSync(statePath, "utf8")) as State;
}

function saveState(statePath: string, state: State): void {
  const tmp = `${statePath}.tmp`;
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, statePath);
}

/** Poll, start a turn for each batch of new events, then save the cursor. */
export async function pollOnce({
  source,
  statePath,
  onEvents,
  maxBatches = 10,
}: PollOptions): Promise<PollOutcome> {
  let state = loadState(statePath);
  const outcome: PollOutcome = { turns: 0, delivered: 0, duplicates: 0, gap: false };

  for (let batch = 0; batch < maxBatches; batch++) {
    const result = await source(state.cursor);
    const seen = new Set(state.seen);
    const fresh: FeedEvent[] = [];
    for (const e of result.events) {
      if (seen.has(e.eventId)) {
        outcome.duplicates++;
        continue;
      }
      seen.add(e.eventId);
      fresh.push(e);
    }

    const gap = result.truncated === true;
    if (fresh.length > 0 || gap) {
      await onEvents({ events: fresh, gap });
      outcome.turns++;
      outcome.delivered += fresh.length;
      outcome.gap ||= gap;
    }

    if (result.cursor !== state.cursor || fresh.length > 0) {
      state = {
        cursor: result.cursor,
        seen: [...state.seen, ...fresh.map((e) => e.eventId)].slice(-SEEN_LIMIT),
      };
      saveState(statePath, state);
    }
    outcome.nextPollMs = result.nextPollMs;
    if (!result.hasMore) break;
  }
  return outcome;
}

/** How long to sleep before the next poll: the source's wish, above a floor. */
export function nextDelay(
  nextPollMs: number | undefined,
  floorMs = 1_000,
  fallbackMs = 60_000,
): number {
  return Math.max(floorMs, nextPollMs ?? fallbackMs);
}

/** The user message a turn starts with. */
export function eventsMessage({ events, gap }: Delivery): string {
  const lines: string[] = [];
  if (gap) {
    lines.push(
      "Some events were missed and cannot be replayed. Check the source directly before relying on what you know.",
    );
  }
  if (events.length > 0) {
    lines.push(`${events.length} new ${events.length === 1 ? "event" : "events"}:`);
    for (const e of events) {
      lines.push(`- [${e.timestamp}] ${e.name} ${JSON.stringify(e.data)}`);
    }
  }
  return lines.join("\n");
}
