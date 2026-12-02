/**
 * labs/durable-loop/durableLoop.ts — an agent loop that survives being killed.
 *
 * Every checkpoint is one SQLite row: `{messages, pending_tool_intent,
 * tool_result}`. The intent is written before the tool runs and the result
 * after it. A new process reads the latest row and carries on.
 *
 * One window cannot be closed from inside the loop: the tool has run and the
 * process dies before the result is saved. The row then says "intended, no
 * result", which is also what it says when the tool never started. What
 * happens next depends on what the tool declares:
 *
 *  - `replay: "safe"`  — reading twice is harmless, so it runs again;
 *  - `replay: "keyed"` — it runs again under the same key, and the tool itself
 *                        recognises the key and does not repeat the effect;
 *  - `replay: "never"` — the loop stops with status `uncertain` and someone
 *                        records what happened with `resolveUncertain`.
 */
import { unansweredCalls, type Message, type Model, type Tool, type ToolCall } from "../shared/agent";

// Loaded this way because the test runner cannot resolve `node:sqlite` as an import.
const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
type Database = InstanceType<typeof DatabaseSync>;

export interface DurableTool extends Omit<Tool, "run"> {
  replay: "safe" | "keyed" | "never";
  /** `key` is the same on every attempt at the same call. */
  run(input: Record<string, unknown>, ctx: { key: string }): string | Promise<string>;
}

export interface ToolResult {
  content: string;
  isError?: boolean;
}

export interface Checkpoint {
  seq: number;
  messages: Message[];
  pending_tool_intent: ToolCall | null;
  tool_result: ToolResult | null;
}

export type DurableResult =
  | { status: "done"; reply: string }
  | { status: "uncertain"; reply: ""; pending: ToolCall };

export interface DurableOptions {
  dbPath: string;
  runId: string;
  /** Needed to start a run; ignored when the run already has checkpoints. */
  message?: string;
  model: Model;
  tools: DurableTool[];
  maxSteps?: number;
}

function open(dbPath: string): Database {
  const db = new DatabaseSync(dbPath);
  db.exec(`CREATE TABLE IF NOT EXISTS checkpoints (
    run_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    messages TEXT NOT NULL,
    pending_tool_intent TEXT,
    tool_result TEXT,
    PRIMARY KEY (run_id, seq)
  )`);
  return db;
}

function rows(db: Database, runId: string): Checkpoint[] {
  const found = db
    .prepare("SELECT seq, messages, pending_tool_intent, tool_result FROM checkpoints WHERE run_id = ? ORDER BY seq")
    .all(runId) as { seq: number; messages: string; pending_tool_intent: string | null; tool_result: string | null }[];
  return found.map((r) => ({
    seq: r.seq,
    messages: JSON.parse(r.messages) as Message[],
    pending_tool_intent: r.pending_tool_intent ? (JSON.parse(r.pending_tool_intent) as ToolCall) : null,
    tool_result: r.tool_result ? (JSON.parse(r.tool_result) as ToolResult) : null,
  }));
}

export function readCheckpoints(dbPath: string, runId: string): Checkpoint[] {
  const db = open(dbPath);
  try {
    return rows(db, runId);
  } finally {
    db.close();
  }
}

function toolMessage(call: ToolCall, result: ToolResult): Message {
  return {
    role: "tool",
    toolCallId: call.id,
    name: call.name,
    content: result.content,
    ...(result.isError ? { isError: true } : {}),
  };
}

/** Start a run, or pick up one that an earlier process left part-way. */
export async function runDurable({
  dbPath,
  runId,
  message,
  model,
  tools,
  maxSteps = 20,
}: DurableOptions): Promise<DurableResult> {
  const db = open(dbPath);
  try {
    const insert = db.prepare(
      "INSERT INTO checkpoints (run_id, seq, messages, pending_tool_intent) VALUES (?, ?, ?, ?)",
    );
    const setResult = db.prepare(
      "UPDATE checkpoints SET tool_result = ? WHERE run_id = ? AND seq = ?",
    );
    const execute = async (call: ToolCall): Promise<ToolResult> => {
      const tool = tools.find((t) => t.name === call.name);
      if (!tool) return { content: `Unknown tool: ${call.name}`, isError: true };
      try {
        return { content: await tool.run(call.input, { key: `${runId}:${call.id}` }) };
      } catch (e) {
        return { content: e instanceof Error ? e.message : String(e), isError: true };
      }
    };

    const saved = rows(db, runId);
    const last = saved.at(-1);
    let seq = saved.length;
    let history: Message[];
    if (!last) {
      if (message === undefined) {
        throw new Error(`Run ${runId} does not exist; pass a message to start it`);
      }
      history = [{ role: "user", content: message }];
    } else {
      history = last.messages;
      const intent = last.pending_tool_intent;
      if (intent && last.tool_result) {
        history.push(toolMessage(intent, last.tool_result));
      } else if (intent) {
        // Intended, no result: the tool may or may not have run.
        const tool = tools.find((t) => t.name === intent.name);
        if (tool && tool.replay === "never") {
          return { status: "uncertain", reply: "", pending: intent };
        }
        const result = await execute(intent);
        setResult.run(JSON.stringify(result), runId, last.seq);
        history.push(toolMessage(intent, result));
      } else {
        const final = history.at(-1);
        if (final?.role === "assistant" && !final.toolCalls?.length) {
          return { status: "done", reply: final.content };
        }
      }
    }

    for (let step = 0; step < maxSteps; step++) {
      const owed = unansweredCalls(history);
      if (owed.length > 0) {
        const call = owed[0];
        insert.run(runId, seq, JSON.stringify(history), JSON.stringify(call));
        const result = await execute(call);
        setResult.run(JSON.stringify(result), runId, seq);
        seq++;
        history.push(toolMessage(call, result));
        continue;
      }
      const turn = await model(history);
      const text = turn.text ?? "";
      if (!turn.toolCalls?.length) {
        history.push({ role: "assistant", content: text });
        insert.run(runId, seq, JSON.stringify(history), null);
        return { status: "done", reply: text };
      }
      history.push({ role: "assistant", content: text, toolCalls: turn.toolCalls });
    }
    throw new Error(`Run ${runId} did not finish within ${maxSteps} steps`);
  } finally {
    db.close();
  }
}

/**
 * Record the outcome of a call the loop could not safely repeat. Whoever calls
 * this has checked the outside world; the loop takes their word for it.
 */
export function resolveUncertain(
  dbPath: string,
  runId: string,
  toolCallId: string,
  result: ToolResult,
): void {
  const db = open(dbPath);
  try {
    const last = rows(db, runId).at(-1);
    if (!last?.pending_tool_intent || last.tool_result) {
      throw new Error(`Run ${runId} has no unresolved call`);
    }
    if (last.pending_tool_intent.id !== toolCallId) {
      throw new Error(
        `Run ${runId} is waiting on call ${last.pending_tool_intent.id}, not ${toolCallId}`,
      );
    }
    db.prepare("UPDATE checkpoints SET tool_result = ? WHERE run_id = ? AND seq = ?").run(
      JSON.stringify(result),
      runId,
      last.seq,
    );
  } finally {
    db.close();
  }
}
