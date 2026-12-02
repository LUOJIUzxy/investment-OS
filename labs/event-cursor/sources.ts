/**
 * labs/event-cursor/sources.ts — sources a poller can read.
 *
 * `logSource` stands in for a server that has real cursors. `listSource` makes
 * a cursor for the common source that has none: a page of items, newest first,
 * such as an RSS feed or GitHub's events endpoint.
 */
import type { FeedEvent, Source } from "./poller";

export interface LogSourceOptions {
  /** Most events returned per poll; the rest are signalled with `hasMore`. */
  maxEvents?: number;
  /** Keep only this many of the newest events, as a source with retention does. */
  keepLast?: number;
  nextPollMs?: number;
}

/** An append-only log whose cursor is an offset into it. */
export function logSource(
  log: readonly FeedEvent[],
  { maxEvents = Infinity, keepLast = Infinity, nextPollMs }: LogSourceOptions = {},
): Source {
  return (cursor) => {
    if (cursor === null) {
      return { events: [], cursor: String(log.length), nextPollMs };
    }
    const firstKept = Math.max(0, log.length - keepLast);
    const asked = Number(cursor);
    const from = Math.max(asked, firstKept);
    const events = log.slice(from, from + maxEvents);
    const end = from + events.length;
    return {
      events,
      cursor: String(end),
      nextPollMs,
      ...(asked < firstKept ? { truncated: true } : {}),
      ...(end < log.length ? { hasMore: true } : {}),
    };
  };
}

/** One entry on a newest-first page. */
export interface ListedItem {
  id: string;
  name: string;
  timestamp: string;
  data: unknown;
}

/**
 * A cursor over a newest-first page. The cursor is the id of the newest item
 * seen. Everything listed above that id is new. When the id is no longer on
 * the page, items in between may have scrolled off unseen, so the result is
 * flagged `truncated`.
 */
export function listSource(
  fetchItems: () => ListedItem[] | Promise<ListedItem[]>,
  { nextPollMs }: { nextPollMs?: number } = {},
): Source {
  const encode = (after: string | null) => JSON.stringify({ after });
  return async (cursor) => {
    const items = await fetchItems();
    const newest = items[0]?.id ?? null;
    if (cursor === null) {
      return { events: [], cursor: encode(newest), nextPollMs };
    }
    const { after } = JSON.parse(cursor) as { after: string | null };
    const at = after === null ? items.length : items.findIndex((i) => i.id === after);
    const newer = at === -1 ? items : items.slice(0, at);
    const events = newer
      .map((i) => ({ eventId: i.id, name: i.name, timestamp: i.timestamp, data: i.data }))
      .reverse();
    return {
      events,
      cursor: encode(newest ?? after),
      nextPollMs,
      ...(at === -1 && items.length > 0 ? { truncated: true } : {}),
    };
  };
}

function decode(text: string): string {
  return text
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function tag(xml: string, name: string): string | undefined {
  const match = new RegExp(`<${name}\\b[^>]*>([\\s\\S]*?)</${name}>`).exec(xml);
  return match ? decode(match[1].trim()) : undefined;
}

/**
 * Items of an RSS 2.0 feed. Enough for a plain feed; it is a pattern match,
 * not an XML parser, and does not handle Atom.
 */
export function parseRss(xml: string): ListedItem[] {
  const items: ListedItem[] = [];
  for (const [, body] of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)) {
    const link = tag(body, "link") ?? "";
    const id = tag(body, "guid") ?? link;
    if (!id) continue;
    const published = tag(body, "pubDate");
    items.push({
      id,
      name: "rss.item",
      timestamp: published ? new Date(published).toISOString() : "",
      data: { title: tag(body, "title") ?? "", link },
    });
  }
  return items;
}

/** A page from GitHub's `GET /repos/{owner}/{repo}/events`. */
export function parseGithubEvents(page: unknown): ListedItem[] {
  if (!Array.isArray(page)) throw new Error("Expected an array of events");
  return page.map((e) => {
    const event = e as {
      id: string;
      type: string;
      created_at: string;
      actor?: { login?: string };
      repo?: { name?: string };
    };
    return {
      id: String(event.id),
      name: event.type,
      timestamp: event.created_at,
      data: { actor: event.actor?.login ?? "", repo: event.repo?.name ?? "" },
    };
  });
}
