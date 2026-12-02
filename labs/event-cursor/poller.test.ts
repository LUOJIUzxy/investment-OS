// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runAgent, scripted, type Message } from "../shared/agent";
import {
  pollOnce,
  nextDelay,
  eventsMessage,
  type Delivery,
  type FeedEvent,
} from "./poller";
import {
  listSource,
  logSource,
  parseRss,
  parseGithubEvents,
  type ListedItem,
} from "./sources";

let statePath: string;
beforeEach(() => {
  statePath = path.join(mkdtempSync(path.join(tmpdir(), "cursor-")), "state.json");
});

const event = (n: number): FeedEvent => ({
  eventId: `e${n}`,
  name: "filing.published",
  timestamp: `2026-12-0${n}T00:00:00Z`,
  data: { title: `Filing ${n}` },
});

/** Records each delivery; stands in for "start an agent turn". */
function recorder() {
  const deliveries: Delivery[] = [];
  return { deliveries, onEvents: (d: Delivery) => void deliveries.push(d) };
}

describe("pollOnce", () => {
  it("starts from now on the first poll: no turn, but a cursor is saved", async () => {
    const log = [event(1), event(2)];
    const { deliveries, onEvents } = recorder();

    const outcome = await pollOnce({ source: logSource(log), statePath, onEvents });

    expect(deliveries).toEqual([]);
    expect(outcome).toMatchObject({ turns: 0, delivered: 0 });
    expect(JSON.parse(readFileSync(statePath, "utf8")).cursor).toBe("2");
  });

  it("starts no turn when nothing arrived since the saved cursor", async () => {
    const log = [event(1)];
    const { deliveries, onEvents } = recorder();
    await pollOnce({ source: logSource(log), statePath, onEvents });

    const outcome = await pollOnce({ source: logSource(log), statePath, onEvents });

    expect(deliveries).toEqual([]);
    expect(outcome.turns).toBe(0);
  });

  it("starts exactly one turn with the new events, oldest first, and moves the cursor", async () => {
    const log = [event(1)];
    const { deliveries, onEvents } = recorder();
    await pollOnce({ source: logSource(log), statePath, onEvents });
    log.push(event(2), event(3));

    const outcome = await pollOnce({ source: logSource(log), statePath, onEvents });

    expect(deliveries).toEqual([{ events: [event(2), event(3)], gap: false }]);
    expect(outcome).toMatchObject({ turns: 1, delivered: 2 });
    // The cursor is on disk, so a later process does not see them again.
    const again = await pollOnce({ source: logSource(log), statePath, onEvents });
    expect(again.turns).toBe(0);
    expect(deliveries).toHaveLength(1);
  });

  it("delivers the same events again when the turn failed, because the cursor did not move", async () => {
    const log = [event(1)];
    await pollOnce({ source: logSource(log), statePath, onEvents: () => {} });
    log.push(event(2));

    await expect(
      pollOnce({
        source: logSource(log),
        statePath,
        onEvents: () => {
          throw new Error("model unavailable");
        },
      }),
    ).rejects.toThrow("model unavailable");

    const { deliveries, onEvents } = recorder();
    await pollOnce({ source: logSource(log), statePath, onEvents });
    expect(deliveries).toEqual([{ events: [event(2)], gap: false }]);
  });

  it("drops an event the source sends twice, by event id", async () => {
    const log = [event(1)];
    const { deliveries, onEvents } = recorder();
    await pollOnce({ source: logSource(log), statePath, onEvents });
    log.push(event(2));
    await pollOnce({ source: logSource(log), statePath, onEvents });
    log.push(event(2), event(3)); // the source repeats e2

    const outcome = await pollOnce({ source: logSource(log), statePath, onEvents });

    expect(deliveries.at(-1)).toEqual({ events: [event(3)], gap: false });
    expect(outcome).toMatchObject({ delivered: 1, duplicates: 1 });
  });

  it("polls again at once while the source says there is more, one turn per batch", async () => {
    const log = [event(1)];
    const source = () => logSource(log, { maxEvents: 2 });
    const { deliveries, onEvents } = recorder();
    await pollOnce({ source: source(), statePath, onEvents });
    log.push(event(2), event(3), event(4), event(5), event(6));

    const outcome = await pollOnce({ source: source(), statePath, onEvents });

    expect(deliveries.map((d) => d.events.map((e) => e.eventId))).toEqual([
      ["e2", "e3"],
      ["e4", "e5"],
      ["e6"],
    ]);
    expect(outcome).toMatchObject({ turns: 3, delivered: 5 });
  });

  it("starts a turn that says events were missed when the source could not serve the cursor", async () => {
    const log = [event(1)];
    const { deliveries, onEvents } = recorder();
    await pollOnce({ source: logSource(log), statePath, onEvents });
    log.push(event(2), event(3), event(4));

    // The source now keeps only the last event: e2 and e3 are gone.
    const outcome = await pollOnce({
      source: logSource(log, { keepLast: 1 }),
      statePath,
      onEvents,
    });

    expect(deliveries).toEqual([{ events: [event(4)], gap: true }]);
    expect(outcome.gap).toBe(true);
  });

  it("reports the source's suggested wait", async () => {
    const outcome = await pollOnce({
      source: logSource([], { nextPollMs: 30_000 }),
      statePath,
      onEvents: () => {},
    });

    expect(outcome.nextPollMs).toBe(30_000);
  });
});

describe("nextDelay", () => {
  it("follows the source but never polls faster than the floor", () => {
    expect(nextDelay(30_000)).toBe(30_000);
    expect(nextDelay(50)).toBe(1_000);
    expect(nextDelay(undefined)).toBe(60_000);
  });
});

describe("an agent turn per delivery", () => {
  it("calls the model only when something new arrived", async () => {
    const log = [event(1)];
    const history: Message[] = [];
    let modelCalls = 0;
    const script = scripted([{ text: "Noted filing 2." }]);
    const onEvents = async (delivery: Delivery) => {
      history.push({ role: "user", content: eventsMessage(delivery) });
      await runAgent({
        model: (h) => {
          modelCalls++;
          return script(h);
        },
        tools: [],
        history,
      });
    };

    await pollOnce({ source: logSource(log), statePath, onEvents });
    await pollOnce({ source: logSource(log), statePath, onEvents });
    expect(modelCalls).toBe(0);

    log.push(event(2));
    await pollOnce({ source: logSource(log), statePath, onEvents });

    expect(modelCalls).toBe(1);
    expect(history[0]).toEqual({
      role: "user",
      content:
        '1 new event:\n- [2026-12-02T00:00:00Z] filing.published {"title":"Filing 2"}',
    });
  });

  it("tells the model when events were missed", () => {
    expect(eventsMessage({ events: [], gap: true })).toBe(
      "Some events were missed and cannot be replayed. Check the source directly before relying on what you know.",
    );
  });
});

describe("listSource: a cursor for a source that has none", () => {
  const item = (n: number): ListedItem => ({
    id: `i${n}`,
    name: "item",
    timestamp: `2026-12-0${n}T00:00:00Z`,
    data: n,
  });
  const ids = (events: FeedEvent[]) => events.map((e) => e.eventId);

  it("returns nothing on the first poll and everything newer than the cursor afterwards", async () => {
    let page = [item(2), item(1)]; // newest first, as feeds are
    const source = listSource(() => page);

    const first = await source(null);
    expect(first.events).toEqual([]);

    page = [item(4), item(3), item(2), item(1)];
    const second = await source(first.cursor);

    expect(ids(second.events)).toEqual(["i3", "i4"]);
    expect(second.truncated).toBeUndefined();
    expect((await source(second.cursor)).events).toEqual([]);
  });

  it("does not skip the first items of a feed that was empty on the first poll", async () => {
    let page: ListedItem[] = [];
    const source = listSource(() => page);
    const first = await source(null);

    page = [item(1)];
    const second = await source(first.cursor);

    expect(ids(second.events)).toEqual(["i1"]);
    expect(second.truncated).toBeUndefined();
  });

  it("flags a gap when the item the cursor names has dropped off the page", async () => {
    let page = [item(1)];
    const source = listSource(() => page);
    const first = await source(null);

    page = [item(9), item(8)]; // i1 is gone: anything between it and i8 was missed
    const second = await source(first.cursor);

    expect(ids(second.events)).toEqual(["i8", "i9"]);
    expect(second.truncated).toBe(true);
  });
});

describe("parsers", () => {
  it("reads items from an RSS feed, using the link where there is no guid", () => {
    const xml = readFileSync(path.resolve("labs/event-cursor/fixtures/feed.xml"), "utf8");

    expect(parseRss(xml)).toEqual([
      {
        id: "filing-3",
        name: "rss.item",
        timestamp: "2026-12-02T14:00:00.000Z",
        data: { title: "NVDA files 10-Q & raises guidance", link: "https://example.test/filings/3" },
      },
      {
        id: "filing-2",
        name: "rss.item",
        timestamp: "2026-12-01T09:30:00.000Z",
        data: { title: "TSM monthly revenue", link: "https://example.test/filings/2" },
      },
      {
        id: "https://example.test/filings/1",
        name: "rss.item",
        timestamp: "2026-11-30T08:00:00.000Z",
        data: { title: "ASML order book update", link: "https://example.test/filings/1" },
      },
    ]);
  });

  it("reads a GitHub events page", () => {
    const page = [
      {
        id: "501",
        type: "PushEvent",
        created_at: "2026-12-02T10:00:00Z",
        actor: { login: "octocat" },
        repo: { name: "octo/repo" },
        payload: { ref: "refs/heads/main", size: 2 },
      },
    ];

    expect(parseGithubEvents(page)).toEqual([
      {
        id: "501",
        name: "PushEvent",
        timestamp: "2026-12-02T10:00:00Z",
        data: { actor: "octocat", repo: "octo/repo" },
      },
    ]);
  });
});

describe("the command line, as two real processes", () => {
  it("prints nothing new on the first run and the new item on the second", () => {
    const dir = path.dirname(statePath);
    const feed = path.join(dir, "feed.xml");
    const fixture = readFileSync(path.resolve("labs/event-cursor/fixtures/feed.xml"), "utf8");
    // Start with the two older items only.
    writeFileSync(feed, fixture.replace(/<item>[\s\S]*?<\/item>/, ""));
    const run = () =>
      spawnSync(
        path.resolve("node_modules/.bin/tsx"),
        [path.resolve("labs/event-cursor/cli.ts"), feed, "--state", statePath],
        { encoding: "utf8" },
      );

    const first = run();
    expect(first.stdout.trim()).toBe("Nothing new. No turn started.");

    copyFileSync(path.resolve("labs/event-cursor/fixtures/feed.xml"), feed);
    const second = run();

    expect(second.stdout).toContain("1 new event:");
    expect(second.stdout).toContain("NVDA files 10-Q & raises guidance");
    expect(run().stdout.trim()).toBe("Nothing new. No turn started.");
  }, 30_000);
});
