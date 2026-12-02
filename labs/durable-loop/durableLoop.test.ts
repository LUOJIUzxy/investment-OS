// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { scripted, type Message } from "../shared/agent";
import {
  runDurable,
  resolveUncertain,
  readCheckpoints,
  type DurableTool,
} from "./durableLoop";
import { script, ledgerTools, readLedger } from "./scenario";

let dir: string;
let dbPath: string;
let ledger: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "durable-"));
  dbPath = path.join(dir, "run.db");
  ledger = path.join(dir, "ledger.jsonl");
});

const MESSAGE = "Move 500 to the broker account.";
const TRANSFER = { id: "c1", name: "transfer", input: { to: "broker", amount: 500 } };

/** Run the scenario in a child process that SIGKILLs itself at `killPoint`. */
function crash(killPoint: string, tool: "keyed" | "unkeyed") {
  const child = spawnSync(
    path.resolve("node_modules/.bin/tsx"),
    [path.resolve("labs/durable-loop/crashRun.ts"), dbPath, ledger, killPoint, tool],
    { encoding: "utf8" },
  );
  // tsx runs the script in a child of its own and reports that child's
  // SIGKILL as exit status 137 (128 + 9).
  expect(child.signal === "SIGKILL" || child.status === 137).toBe(true);
}

/** Count model and tool calls made by this process. */
function counted(tool: DurableTool) {
  const counts = { model: 0, tool: 0 };
  return {
    counts,
    model: (h: readonly Message[]) => {
      counts.model++;
      return scripted(script)(h);
    },
    tools: [
      {
        ...tool,
        run: (input: Record<string, unknown>, ctx: { key: string }) => {
          counts.tool++;
          return tool.run(input, ctx);
        },
      },
    ],
  };
}

describe("a durable loop on SQLite", () => {
  it("saves the intent before the tool runs and the result after it", async () => {
    const { keyed } = ledgerTools(ledger);

    const result = await runDurable({
      dbPath,
      runId: "r1",
      message: MESSAGE,
      model: scripted(script),
      tools: [keyed],
    });

    expect(result).toEqual({ status: "done", reply: "Transferred 500 to the broker account." });
    expect(readLedger(ledger)).toEqual([{ key: "r1:c1", to: "broker", amount: 500 }]);
    const rows = readCheckpoints(dbPath, "r1");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      seq: 0,
      messages: [
        { role: "user", content: MESSAGE },
        { role: "assistant", content: "", toolCalls: [TRANSFER] },
      ],
      pending_tool_intent: TRANSFER,
      tool_result: { content: "Transferred 500 to broker (ref r1:c1)" },
    });
    expect(rows[1].pending_tool_intent).toBeNull();
    expect(rows[1].messages.at(-1)).toEqual({
      role: "assistant",
      content: "Transferred 500 to the broker account.",
    });
  });

  it("returns the saved answer for a finished run without calling the model or the tool", async () => {
    const { keyed } = ledgerTools(ledger);
    await runDurable({ dbPath, runId: "r1", message: MESSAGE, model: scripted(script), tools: [keyed] });
    const again = counted(keyed);

    const result = await runDurable({ dbPath, runId: "r1", message: MESSAGE, ...again });

    expect(result).toEqual({ status: "done", reply: "Transferred 500 to the broker account." });
    expect(again.counts).toEqual({ model: 0, tool: 0 });
    expect(readLedger(ledger)).toHaveLength(1);
  });

  it("gives each call in one turn its own checkpoint", async () => {
    const lookups: string[] = [];
    const lookup: DurableTool = {
      name: "lookup",
      description: "Read a balance",
      inputSchema: {},
      replay: "safe",
      run: (input) => {
        lookups.push(String(input.account));
        return "1000";
      },
    };
    const twoCalls = scripted([
      {
        toolCalls: [
          { id: "a", name: "lookup", input: { account: "cash" } },
          { id: "b", name: "lookup", input: { account: "broker" } },
        ],
      },
      { text: "Both read." },
    ]);

    await runDurable({ dbPath, runId: "r2", message: "Read both.", model: twoCalls, tools: [lookup] });

    const rows = readCheckpoints(dbPath, "r2");
    expect(rows.map((r) => r.pending_tool_intent?.id ?? null)).toEqual(["a", "b", null]);
    expect(lookups).toEqual(["cash", "broker"]);
  });
});

describe("killed with SIGKILL mid-task, then resumed by a new process", () => {
  it("killed after the intent was saved, before the tool ran: the tool runs once", async () => {
    crash("after-intent", "keyed");
    expect(readLedger(ledger)).toEqual([]);
    const last = readCheckpoints(dbPath, "r1").at(-1)!;
    expect(last.pending_tool_intent).toEqual(TRANSFER);
    expect(last.tool_result).toBeNull();

    const resumed = counted(ledgerTools(ledger).keyed);
    const result = await runDurable({ dbPath, runId: "r1", ...resumed });

    expect(result).toEqual({ status: "done", reply: "Transferred 500 to the broker account." });
    expect(readLedger(ledger)).toHaveLength(1);
    // The model's first turn was saved, so only its second turn is asked for.
    expect(resumed.counts).toEqual({ model: 1, tool: 1 });
  }, 30_000);

  it("killed after the tool ran, before its result was saved: the transfer is not repeated", async () => {
    crash("after-effect", "keyed");
    expect(readLedger(ledger)).toHaveLength(1);
    expect(readCheckpoints(dbPath, "r1").at(-1)!.tool_result).toBeNull();

    const resumed = counted(ledgerTools(ledger).keyed);
    const result = await runDurable({ dbPath, runId: "r1", ...resumed });

    expect(result.status).toBe("done");
    // The tool was called again under the same key and recognised it.
    expect(resumed.counts.tool).toBe(1);
    expect(readLedger(ledger)).toEqual([{ key: "r1:c1", to: "broker", amount: 500 }]);
    expect(readCheckpoints(dbPath, "r1")[0].tool_result).toEqual({
      content: "Transferred 500 to broker (ref r1:c1)",
    });
  }, 30_000);

  it("killed after the result was saved: the tool is not called at all on resume", async () => {
    crash("after-result", "keyed");

    const resumed = counted(ledgerTools(ledger).keyed);
    const result = await runDurable({ dbPath, runId: "r1", ...resumed });

    expect(result.status).toBe("done");
    expect(resumed.counts).toEqual({ model: 1, tool: 0 });
    expect(readLedger(ledger)).toHaveLength(1);
  }, 30_000);

  it("stops and asks when the tool cannot tell a retry from a new call", async () => {
    crash("after-effect", "unkeyed");
    expect(readLedger(ledger)).toHaveLength(1);

    const resumed = counted(ledgerTools(ledger).unkeyed);
    const result = await runDurable({ dbPath, runId: "r1", ...resumed });

    expect(result).toEqual({ status: "uncertain", reply: "", pending: TRANSFER });
    expect(resumed.counts).toEqual({ model: 0, tool: 0 });
    expect(readLedger(ledger)).toHaveLength(1);

    // Someone checks the ledger and records what happened.
    resolveUncertain(dbPath, "r1", "c1", { content: "Transferred 500 to broker" });
    const finished = await runDurable({ dbPath, runId: "r1", ...resumed });

    expect(finished.status).toBe("done");
    expect(resumed.counts).toEqual({ model: 1, tool: 0 });
    expect(readLedger(ledger)).toHaveLength(1);
  }, 30_000);

  it("pays twice when such a tool is wrongly marked safe to replay", async () => {
    crash("after-effect", "unkeyed");
    const mislabelled: DurableTool = { ...ledgerTools(ledger).unkeyed, replay: "safe" };

    await runDurable({ dbPath, runId: "r1", model: scripted(script), tools: [mislabelled] });

    expect(readLedger(ledger)).toHaveLength(2);
  }, 30_000);
});

describe("resolveUncertain", () => {
  it("refuses a call id the run is not waiting on", async () => {
    crash("after-effect", "unkeyed");

    expect(() => resolveUncertain(dbPath, "r1", "c9", { content: "x" })).toThrow(
      "Run r1 is waiting on call c1, not c9",
    );
  }, 30_000);

  it("refuses when nothing is unresolved", async () => {
    const { keyed } = ledgerTools(ledger);
    await runDurable({ dbPath, runId: "r1", message: MESSAGE, model: scripted(script), tools: [keyed] });

    expect(() => resolveUncertain(dbPath, "r1", "c1", { content: "x" })).toThrow(
      "Run r1 has no unresolved call",
    );
  });
});

describe("starting", () => {
  it("needs a message for a run that does not exist yet", async () => {
    await expect(
      runDurable({ dbPath, runId: "new", model: scripted(script), tools: [] }),
    ).rejects.toThrow("Run new does not exist; pass a message to start it");
  });
});
