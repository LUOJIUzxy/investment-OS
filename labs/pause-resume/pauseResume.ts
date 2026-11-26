/**
 * Pause and resume: the agent process does not wait for a slow tool. It saves
 * its history to a JSON file and returns; whoever holds the result later calls
 * `wake`, possibly from a different process, and the run carries on.
 *
 * The file is the only thing the two halves share.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { runAgent, type Message, type Model, type Tool, type ToolCall } from "../shared/agent";

export interface SavedRun {
  status: "paused" | "done";
  history: Message[];
  /** The slow call the run is waiting on (when paused). */
  pending?: ToolCall;
  /** The final answer (when done). */
  reply?: string;
}

export interface Deps {
  model: Model;
  tools: Tool[];
  /** Names of tools that must not run inside the agent process. */
  slowTools: string[];
  /** Hand the slow call to whatever will actually do the work. Called after the state is on disk. */
  onSlowCall?(call: ToolCall): void | Promise<void>;
}

/** Write through a temp file so a kill mid-write cannot leave half a state file. */
function save(statePath: string, run: SavedRun): void {
  const tmp = `${statePath}.tmp`;
  writeFileSync(tmp, JSON.stringify(run, null, 2));
  renameSync(tmp, statePath);
}

export function loadRun(statePath: string): SavedRun {
  return JSON.parse(readFileSync(statePath, "utf8")) as SavedRun;
}

async function advance(statePath: string, history: Message[], deps: Deps): Promise<SavedRun> {
  const result = await runAgent({
    model: deps.model,
    tools: deps.tools,
    history,
    hooks: {
      beforeTool: (call) => (deps.slowTools.includes(call.name) ? { pause: true } : undefined),
    },
  });
  if (result.status === "done") {
    const run: SavedRun = { status: "done", history, reply: result.reply };
    save(statePath, run);
    return run;
  }
  const run: SavedRun = { status: "paused", history, pending: result.pending };
  // State first, then the job: if we die in between, the job was never sent and
  // can be sent again by id. The other order could deliver a result to a run
  // that has no record of asking for it.
  save(statePath, run);
  await deps.onSlowCall?.(result.pending);
  return run;
}

/** Begin a run. Refuses to overwrite a state file that is already there. */
export async function start(statePath: string, message: string, deps: Deps): Promise<SavedRun> {
  if (existsSync(statePath)) {
    throw new Error(`${statePath} already exists; wake that run or choose another file`);
  }
  return advance(statePath, [{ role: "user", content: message }], deps);
}

/** Deliver the slow tool's result and continue. Accepts only the call the run is waiting on, once. */
export async function wake(
  statePath: string,
  toolCallId: string,
  result: string,
  deps: Deps,
): Promise<SavedRun> {
  const run = loadRun(statePath);
  if (run.status !== "paused" || !run.pending) {
    throw new Error(`Run is not waiting on anything (status: ${run.status})`);
  }
  if (run.pending.id !== toolCallId) {
    throw new Error(`Run is waiting on call ${run.pending.id}, not ${toolCallId}`);
  }
  run.history.push({ role: "tool", toolCallId, name: run.pending.name, content: result });
  return advance(statePath, run.history, deps);
}
