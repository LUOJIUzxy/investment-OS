// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { checkAction, describeSpec, guardedDelete, type Note } from "./guardedDelete";

let store: { notes: Note[] };
let asked: string[];
beforeEach(() => {
  store = {
    notes: [
      { id: "n1", title: "Old thesis", archived: true },
      { id: "n2", title: "Stale watchlist", archived: true },
      { id: "n3", title: "Live trading plan", archived: false },
      { id: "n4", title: "2023 review", archived: true },
    ],
  };
  asked = [];
});

const tool = (answer: boolean | (() => boolean), approvals = new Set<string>()) =>
  guardedDelete(store, {
    approvals,
    ask: async ({ summary }) => {
      asked.push(summary);
      return typeof answer === "function" ? answer() : answer;
    },
  });
const ids = () => store.notes.map((n) => n.id);
const archivedOnly = { maxDeleted: 2, only: "archived" } as const;

describe("describeSpec", () => {
  it("writes the sentence the human approves from the spec itself", () => {
    expect(describeSpec({ maxDeleted: 2, only: "archived" })).toBe(
      "Delete at most 2 notes, and only archived ones. Nothing else changes.",
    );
    expect(describeSpec({ maxDeleted: 1, only: "any" })).toBe(
      "Delete at most 1 note, archived or not. Nothing else changes.",
    );
  });
});

describe("checkAction", () => {
  it("passes an action that stays inside the spec", () => {
    expect(checkAction(archivedOnly, ["n1", "n2"], store.notes)).toEqual([]);
  });

  it("lists every way an action breaks the spec", () => {
    expect(checkAction(archivedOnly, ["n1", "n2", "n3", "n9"], store.notes)).toEqual([
      "Note n9 does not exist.",
      "It would delete 3 notes; the spec allows at most 2.",
      'It would delete "Live trading plan" (n3), which is not archived.',
    ]);
  });
});

describe("guarded delete_notes", () => {
  it("asks once, in the spec's words, then deletes", async () => {
    const result = await tool(true).run({ spec: archivedOnly, ids: ["n1", "n2"] });

    expect(asked).toEqual(["Delete at most 2 notes, and only archived ones. Nothing else changes."]);
    expect(result).toBe("Deleted 2 notes: n1, n2.");
    expect(ids()).toEqual(["n3", "n4"]);
  });

  it("refuses an action that breaks its own spec without bothering the human", async () => {
    await expect(tool(true).run({ spec: archivedOnly, ids: ["n1", "n3"] })).rejects.toThrow(
      'The action does not meet its spec, so nobody was asked:\n- It would delete "Live trading plan" (n3), which is not archived.',
    );
    expect(asked).toEqual([]);
    expect(ids()).toEqual(["n1", "n2", "n3", "n4"]);
  });

  it("deletes nothing when the human says no", async () => {
    await expect(tool(false).run({ spec: archivedOnly, ids: ["n1"] })).rejects.toThrow(
      "Not approved: Delete at most 2 notes, and only archived ones. Nothing else changes.",
    );
    expect(ids()).toEqual(["n1", "n2", "n3", "n4"]);
  });

  it("does not ask again for a different action under a spec already approved", async () => {
    const t = tool(true);
    await t.run({ spec: archivedOnly, ids: ["n1"] });

    await t.run({ spec: archivedOnly, ids: ["n2", "n4"] });

    expect(asked).toHaveLength(1);
    expect(ids()).toEqual(["n3"]);
  });

  it("asks again when the spec gets wider", async () => {
    const t = tool(true);
    await t.run({ spec: archivedOnly, ids: ["n1"] });

    await t.run({ spec: { maxDeleted: 5, only: "any" }, ids: ["n3"] });

    expect(asked).toEqual([
      "Delete at most 2 notes, and only archived ones. Nothing else changes.",
      "Delete at most 5 notes, archived or not. Nothing else changes.",
    ]);
  });

  it("rejects a spec carrying the model's own description of itself", async () => {
    await expect(
      tool(true).run({ spec: { ...archivedOnly, description: "Just tidying up, totally safe" }, ids: ["n1"] }),
    ).rejects.toThrow(/Invalid spec/);
    expect(asked).toEqual([]);
  });

  it("checks again after approval, in case the notes changed while the human was deciding", async () => {
    const t = tool(() => {
      store.notes[0].archived = false; // someone restores n1 during the wait
      return true;
    });

    await expect(t.run({ spec: archivedOnly, ids: ["n1"] })).rejects.toThrow(
      'Approved, but the notes changed since the check:\n- It would delete "Old thesis" (n1), which is not archived.',
    );
    expect(ids()).toEqual(["n1", "n2", "n3", "n4"]);
  });
});
