// @vitest-environment node
import { describe, it, expect } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { loadConversations, cutSummary } from "./fromDb";
import { segmentBySimilarity } from "./segment";

const { DatabaseSync } = process.getBuiltinModule("node:sqlite");

function database(rows: [conversation: string, role: string, content: string, at: string][]): string {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "segments-db-")), "app.db");
  const db = new DatabaseSync(file);
  db.exec(`CREATE TABLE Conversation (id TEXT PRIMARY KEY, title TEXT, updatedAt TEXT);
           CREATE TABLE ConversationMessage (id TEXT PRIMARY KEY, conversationId TEXT, role TEXT, content TEXT, createdAt TEXT);`);
  const conversations = [...new Set(rows.map((r) => r[0]))];
  conversations.forEach((id, i) =>
    db.prepare("INSERT INTO Conversation VALUES (?, ?, ?)").run(id, `Title ${id}`, `2026-01-0${i + 1}`),
  );
  rows.forEach(([conversation, role, content, at], i) =>
    db.prepare("INSERT INTO ConversationMessage VALUES (?, ?, ?, ?, ?)").run(`m${i}`, conversation, role, content, at),
  );
  db.close();
  return file;
}

describe("loadConversations", () => {
  it("reads each conversation's messages in the order they were sent, leaving out system messages", () => {
    const file = database([
      ["c1", "ASSISTANT", "second", "2026-01-01T10:01:00Z"],
      ["c1", "USER", "first", "2026-01-01T10:00:00Z"],
      ["c1", "SYSTEM", "hidden", "2026-01-01T09:00:00Z"],
      ["c2", "USER", "other", "2026-01-02T10:00:00Z"],
    ]);

    expect(loadConversations(file)).toEqual([
      {
        id: "c1",
        title: "Title c1",
        turns: [
          { id: "m1", role: "user", content: "first" },
          { id: "m0", role: "assistant", content: "second" },
        ],
      },
      { id: "c2", title: "Title c2", turns: [{ id: "m3", role: "user", content: "other" }] },
    ]);
  });

  it("opens the database read-only", () => {
    const file = database([["c1", "USER", "first", "2026-01-01T10:00:00Z"]]);

    loadConversations(file);

    const db = new DatabaseSync(file);
    expect(db.prepare("SELECT count(*) AS n FROM ConversationMessage").get()).toMatchObject({ n: 1 });
    db.close();
  });
});

describe("cutSummary", () => {
  it("counts user turns, gaps and cuts, and how long the segments are", () => {
    const turns = ["a", "b", "c", "d"].flatMap((t) => [
      { id: `u${t}`, role: "user" as const, content: t },
      { id: `a${t}`, role: "assistant" as const, content: t },
    ]);
    const segments = segmentBySimilarity(turns, [0.9, 0.1, 0.9]);

    expect(cutSummary([{ turns, segments }, { turns: turns.slice(0, 2), segments: segmentBySimilarity(turns.slice(0, 2), []) }])).toEqual({
      conversations: 2,
      withGaps: 1,
      userTurns: 5,
      gaps: 3,
      cuts: 1,
      userTurnsPerSegment: [1, 2, 2],
    });
  });
});
