// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { scripted, type Tool } from "../shared/agent";
import { start, wake, loadRun } from "./pauseResume";

let dir: string;
let statePath: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "pause-resume-"));
  statePath = path.join(dir, "run.json");
});

const lookup: Tool = {
  name: "quick_lookup",
  description: "Fast.",
  inputSchema: { type: "object" },
  run: () => "SPY last close 512.30",
};
const backtest: Tool = {
  name: "run_backtest",
  description: "Slow: takes minutes.",
  inputSchema: { type: "object" },
  run: () => { throw new Error("the slow tool must never run inside the agent process"); },
};
const model = scripted([
  { toolCalls: [{ id: "c1", name: "quick_lookup", input: { ticker: "SPY" } }] },
  { toolCalls: [{ id: "c2", name: "run_backtest", input: { rule: "200dma" } }] },
  { text: "Backtest finished." },
]);
const deps = { model, tools: [lookup, backtest], slowTools: ["run_backtest"] };

describe("pause and resume", () => {
  it("runs fast tools, then saves its history and stops at the slow tool", async () => {
    const submitted: string[] = [];

    const run = await start(statePath, "Backtest the 200-day rule on SPY", {
      ...deps,
      onSlowCall: (call) => { submitted.push(call.id); },
    });

    expect(run.status).toBe("paused");
    expect(run.pending).toEqual({ id: "c2", name: "run_backtest", input: { rule: "200dma" } });
    expect(submitted).toEqual(["c2"]);
    expect(loadRun(statePath)).toEqual(run);
    expect(run.history.map((m) => m.role)).toEqual(["user", "assistant", "tool", "assistant"]);
  });

  it("finishes when woken with the slow tool's result, from the file alone", async () => {
    await start(statePath, "Backtest the 200-day rule on SPY", deps);

    const run = await wake(statePath, "c2", "CAGR 7.1%, max drawdown 19%", deps);

    expect(run.status).toBe("done");
    expect(run.reply).toBe("Backtest finished.");
    expect(run.history[4]).toEqual({
      role: "tool",
      toolCallId: "c2",
      name: "run_backtest",
      content: "CAGR 7.1%, max drawdown 19%",
    });
    expect(loadRun(statePath).status).toBe("done");
  });

  it("refuses a result for a call that is not the one waiting", async () => {
    await start(statePath, "go", deps);

    await expect(wake(statePath, "c9", "x", deps)).rejects.toThrow(
      "Run is waiting on call c2, not c9",
    );
    expect(loadRun(statePath).status).toBe("paused");
  });

  it("refuses a second delivery of the same result", async () => {
    await start(statePath, "go", deps);
    await wake(statePath, "c2", "first", deps);

    await expect(wake(statePath, "c2", "second", deps)).rejects.toThrow(
      "Run is not waiting on anything (status: done)",
    );
    expect(loadRun(statePath).history.filter((m) => m.role === "tool" && m.toolCallId === "c2")).toHaveLength(1);
  });

  it("will not start over an existing run file", async () => {
    await start(statePath, "go", deps);

    await expect(start(statePath, "again", deps)).rejects.toThrow("already exists");
  });

  it("works across two real processes: one exits at the slow tool, another finishes the run", () => {
    const tsx = path.resolve("node_modules/.bin/tsx");
    const cli = path.resolve("labs/pause-resume/cli.ts");

    const first = execFileSync(tsx, [cli, "start", statePath, "Backtest the 200-day rule on SPY"], { encoding: "utf8" });

    expect(first.trim()).toBe("paused: waiting on c2 (run_backtest)");
    expect(existsSync(statePath)).toBe(true);
    expect(JSON.parse(readFileSync(statePath, "utf8")).status).toBe("paused");

    const second = execFileSync(tsx, [cli, "wake", statePath, "c2", "CAGR 7.1%"], { encoding: "utf8" });

    expect(second.trim()).toBe("done: The backtest came back with: CAGR 7.1%");
  }, 30_000);
});
