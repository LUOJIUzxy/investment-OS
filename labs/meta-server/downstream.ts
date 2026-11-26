/** Three small servers to sit behind the meta-server. Twelve tools, canned answers. */
import type { McpServerDef } from "./mcp";

const str = (description: string) => ({ type: "string", description });
const obj = (properties: Record<string, unknown>, required: string[]) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});

export function downstreamServers(): McpServerDef[] {
  return [
    {
      name: "notes",
      description: "The investor's own notes: search them, read one, write a new one, archive an old one.",
      tools: [
        {
          name: "search_notes",
          description: "Search note titles and bodies. Returns up to `limit` matches, newest first, with id, title and a short excerpt.",
          inputSchema: obj(
            {
              query: str("Words to look for. Matched case-insensitively against title and body."),
              limit: { type: "integer", minimum: 1, maximum: 50, description: "Most matches to return. Defaults to 10." },
            },
            ["query"],
          ),
          run: (a) => `1 match for "${String(a.query)}": n7 "Semis thesis" — …sized too large into earnings…`,
        },
        {
          name: "get_note",
          description: "Read one note in full. Returns its title, body, tags and the dates it was created and last edited.",
          inputSchema: obj({ id: str("The note id, as returned by search_notes.") }, ["id"]),
          run: (a) => `Note ${String(a.id)}: "Semis thesis" (edited 2026-10-02)\nSized too large into earnings.`,
        },
        {
          name: "create_note",
          description: "Write a new note. Returns the new note's id.",
          inputSchema: obj(
            {
              title: str("A short title."),
              body: str("The note text, in Markdown."),
              tags: { type: "array", items: { type: "string" }, description: "Optional labels." },
            },
            ["title", "body"],
          ),
          run: () => "Created note n31.",
        },
        {
          name: "archive_note",
          description: "Hide a note from search without deleting it. Can be undone.",
          inputSchema: obj({ id: str("The note id.") }, ["id"]),
          run: (a) => `Archived note ${String(a.id)}.`,
        },
      ],
    },
    {
      name: "prices",
      description: "Market data for listed stocks and funds: latest quote, price history, fundamentals and the day's movers.",
      tools: [
        {
          name: "get_quote",
          description: "Latest price for one ticker. Returns price, currency and the change since the previous close.",
          inputSchema: obj({ ticker: str("Exchange ticker symbol, for example NVDA.") }, ["ticker"]),
          run: (a) => `${String(a.ticker)} 131.20 USD (+1.4% today)`,
        },
        {
          name: "get_history",
          description: "Daily closing prices for one ticker between two dates. Returns one line per trading day.",
          inputSchema: obj(
            {
              ticker: str("Exchange ticker symbol."),
              from: str("First day, as YYYY-MM-DD."),
              to: str("Last day, as YYYY-MM-DD. Defaults to today."),
              adjusted: { type: "boolean", description: "Adjust for splits and dividends. Defaults to true." },
            },
            ["ticker", "from"],
          ),
          run: (a) => `${String(a.ticker)} ${String(a.from)}: 128.40\n${String(a.ticker)} next day: 131.20`,
        },
        {
          name: "get_fundamentals",
          description: "Valuation and profitability figures for one company: market value, P/E, revenue growth and margins.",
          inputSchema: obj(
            {
              ticker: str("Exchange ticker symbol."),
              period: { type: "string", enum: ["ttm", "annual", "quarterly"], description: "Reporting period. Defaults to ttm." },
            },
            ["ticker"],
          ),
          run: (a) => `${String(a.ticker)}: P/E 48, revenue growth 61%, gross margin 74%`,
        },
        {
          name: "list_movers",
          description: "The stocks that rose or fell most today in one market.",
          inputSchema: obj(
            {
              market: { type: "string", enum: ["us", "hk", "cn"], description: "Which market." },
              direction: { type: "string", enum: ["up", "down"], description: "Gainers or losers." },
              limit: { type: "integer", minimum: 1, maximum: 25, description: "How many to list. Defaults to 10." },
            },
            ["market", "direction"],
          ),
          run: () => "1. SMCI +9.8%\n2. AMD +4.1%",
        },
      ],
    },
    {
      name: "calendar",
      description: "The investor's personal calendar: list events, add or cancel one, and find free time.",
      tools: [
        {
          name: "list_events",
          description: "Events between two dates. Returns one line per event with its id, start time and title.",
          inputSchema: obj({ from: str("First day, as YYYY-MM-DD."), to: str("Last day, as YYYY-MM-DD.") }, ["from", "to"]),
          run: () => "e4 2026-11-27 09:00 Portfolio review",
        },
        {
          name: "create_event",
          description: "Add an event. Returns the new event's id.",
          inputSchema: obj(
            {
              title: str("What the event is."),
              start: str("Start, as an ISO 8601 date and time."),
              minutes: { type: "integer", minimum: 5, description: "Length in minutes. Defaults to 30." },
            },
            ["title", "start"],
          ),
          run: () => "Created event e5.",
        },
        {
          name: "find_free_time",
          description: "Gaps of at least a given length on one day, within working hours.",
          inputSchema: obj(
            { day: str("The day, as YYYY-MM-DD."), minutes: { type: "integer", minimum: 5, description: "Shortest gap worth returning." } },
            ["day", "minutes"],
          ),
          run: () => "10:00–12:00, 14:30–17:00",
        },
        {
          name: "cancel_event",
          description: "Cancel an event by id. Cannot be undone.",
          inputSchema: obj({ id: str("The event id, as returned by list_events.") }, ["id"]),
          run: (a) => `Cancelled event ${String(a.id)}.`,
        },
      ],
    },
  ];
}
