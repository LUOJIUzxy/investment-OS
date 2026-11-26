// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runSteps, recover, readJournal } from "./journal";
import { fileTools, readRecords } from "./tools";

let dir: string;
let journal: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "kill-undo-"));
  journal = path.join(dir, "journal.jsonl");
});

const steps = () => [
  { tool: "write_file", args: { path: path.join(dir, "plan.md"), content: "new plan" } },
  { tool: "create_record", args: { store: path.join(dir, "records.json"), id: "trade-1" } },
  { tool: "write_file", args: { path: path.join(dir, "summary.md"), content: "summary" } },
];

describe("compensating actions that survive a kill", () => {
  it("runs every step and marks the run committed", async () => {
    await runSteps(journal, fileTools, steps());

    expect(readFileSync(path.join(dir, "plan.md"), "utf8")).toBe("new plan");
    expect(readRecords(path.join(dir, "records.json"))).toEqual([{ id: "trade-1", archived: false }]);
    expect(readJournal(journal).at(-1)).toEqual({ type: "commit" });
    expect(await recover(journal, fileTools)).toEqual({ status: "clean", undone: [] });
  });

  it("undoes the finished steps in reverse when a later step throws", async () => {
    const failing = { ...fileTools, write_file: { ...fileTools.write_file } };
    const realDo = fileTools.write_file.do;
    failing.write_file.do = async (args) => {
      if (String(args.path).endsWith("summary.md")) throw new Error("disk full");
      return realDo(args);
    };

    await expect(runSteps(journal, failing, steps())).rejects.toThrow("disk full");

    expect(existsSync(path.join(dir, "plan.md"))).toBe(false);
    expect(readRecords(path.join(dir, "records.json"))).toEqual([{ id: "trade-1", archived: true }]);
    expect(readJournal(journal).at(-1)).toEqual({ type: "rolled_back" });
  });

  it("puts back what an overwritten file held, rather than deleting it", async () => {
    writeFileSync(path.join(dir, "plan.md"), "old plan");
    const failing = {
      ...fileTools,
      create_record: { ...fileTools.create_record, do: async () => { throw new Error("nope"); } },
    };

    await expect(runSteps(journal, failing, steps())).rejects.toThrow("nope");

    expect(readFileSync(path.join(dir, "plan.md"), "utf8")).toBe("old plan");
  });

  it("after a real SIGKILL mid-step, recover leaves things clean and a rerun applies once", async () => {
    writeFileSync(path.join(dir, "plan.md"), "old plan");
    const tsx = path.resolve("node_modules/.bin/tsx");
    const child = spawnSync(tsx, [path.resolve("labs/kill-and-undo/crashRun.ts"), dir], { encoding: "utf8" });

    // The process died by signal, part-way: step 1 applied, step 2 applied but
    // never recorded as done, step 3 never started.
    expect(child.signal ?? child.status).not.toBe(0);
    expect(readFileSync(path.join(dir, "plan.md"), "utf8")).toBe("new plan");
    expect(readRecords(path.join(dir, "records.json"))).toEqual([{ id: "trade-1", archived: false }]);
    expect(existsSync(path.join(dir, "summary.md"))).toBe(false);
    expect(readJournal(journal).map((e) => e.type)).toEqual(["begin", "done", "begin"]);

    const recovered = await recover(journal, fileTools);

    expect(recovered).toEqual({ status: "rolled_back", undone: ["create_record", "write_file"] });
    expect(readFileSync(path.join(dir, "plan.md"), "utf8")).toBe("old plan");
    expect(readRecords(path.join(dir, "records.json"))).toEqual([{ id: "trade-1", archived: true }]);

    // Recovering twice changes nothing.
    expect(await recover(journal, fileTools)).toEqual({ status: "clean", undone: [] });

    // A fresh run now applies exactly once.
    const journal2 = path.join(dir, "journal2.jsonl");
    await runSteps(journal2, fileTools, steps());
    expect(readFileSync(path.join(dir, "plan.md"), "utf8")).toBe("new plan");
    expect(readRecords(path.join(dir, "records.json"))).toEqual([{ id: "trade-1", archived: false }]);
  }, 30_000);

  it("refuses to start a new run on a journal that still needs recovery", async () => {
    writeFileSync(journal, JSON.stringify({ type: "begin", index: 0, tool: "write_file", args: { path: path.join(dir, "x"), content: "x" }, before: null }) + "\n");

    await expect(runSteps(journal, fileTools, steps())).rejects.toThrow("needs recovery");
  });
});
