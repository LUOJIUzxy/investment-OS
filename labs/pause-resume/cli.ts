/**
 * Two commands, meant to be run as two separate processes:
 *
 *   tsx labs/pause-resume/cli.ts start <state.json> "<request>"
 *   tsx labs/pause-resume/cli.ts wake  <state.json> <callId> "<result>"
 *
 * The model here is a stand-in that decides from the history alone.
 */
import type { Model, Tool } from "../shared/agent";
import { start, wake, type Deps } from "./pauseResume";

const model: Model = (history) => {
  const results = history.filter((m) => m.role === "tool");
  if (results.length === 0) {
    return { toolCalls: [{ id: "c1", name: "quick_lookup", input: { ticker: "SPY" } }] };
  }
  if (results.length === 1) {
    return { toolCalls: [{ id: "c2", name: "run_backtest", input: { rule: "200dma" } }] };
  }
  return { text: `The backtest came back with: ${results[1].content}` };
};

const tools: Tool[] = [
  {
    name: "quick_lookup",
    description: "Last close for a ticker.",
    inputSchema: { type: "object", properties: { ticker: { type: "string" } }, required: ["ticker"] },
    run: () => "SPY last close 512.30",
  },
  {
    name: "run_backtest",
    description: "Backtest a rule. Takes minutes; the result is delivered later.",
    inputSchema: { type: "object", properties: { rule: { type: "string" } }, required: ["rule"] },
    run: () => {
      throw new Error("run_backtest is slow and never runs in this process");
    },
  },
];

const deps: Deps = { model, tools, slowTools: ["run_backtest"] };

async function main() {
  const [command, statePath, ...rest] = process.argv.slice(2);
  const run =
    command === "start"
      ? await start(statePath, rest[0], deps)
      : command === "wake"
        ? await wake(statePath, rest[0], rest[1], deps)
        : null;
  if (!run) throw new Error("Usage: cli.ts start <state> <request> | wake <state> <callId> <result>");
  console.log(
    run.status === "paused"
      ? `paused: waiting on ${run.pending?.id} (${run.pending?.name})`
      : `done: ${run.reply}`,
  );
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
