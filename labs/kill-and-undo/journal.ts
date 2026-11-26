/**
 * Compensating actions that survive a hard kill.
 *
 * An undo held in memory dies with the process. Here every step is written to
 * a journal BEFORE it takes effect, together with what the undo will need
 * (the tool name, its arguments and a snapshot of what was there before), so a
 * later process can read the journal and put things back.
 *
 * Because a kill can land between an effect and its "done" record, recovery
 * undoes every step that was begun, finished or not. Undo functions therefore
 * have to be safe to run on a step that never took effect, and safe to run twice.
 */
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, writeSync } from "node:fs";

export interface UndoableTool {
  /** Capture whatever undo will need to put back. Runs before `do`. */
  snapshot?(args: Record<string, unknown>): unknown;
  do(args: Record<string, unknown>): Promise<void>;
  undo(args: Record<string, unknown>, before: unknown): Promise<void>;
}

export interface Step {
  tool: string;
  args: Record<string, unknown>;
}

export type Entry =
  | { type: "begin"; index: number; tool: string; args: Record<string, unknown>; before: unknown }
  | { type: "done"; index: number }
  | { type: "commit" }
  | { type: "rolled_back" };

/** Append one entry and force it to disk before returning. */
function append(journalPath: string, entry: Entry): void {
  const fd = openSync(journalPath, "a");
  try {
    writeSync(fd, JSON.stringify(entry) + "\n");
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
}

export function readJournal(journalPath: string): Entry[] {
  if (!existsSync(journalPath)) return [];
  const entries: Entry[] = [];
  for (const line of readFileSync(journalPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      entries.push(JSON.parse(line) as Entry);
    } catch {
      // A kill mid-append leaves a torn last line. Its step never began.
      break;
    }
  }
  return entries;
}

function unfinished(entries: Entry[]): boolean {
  const last = entries.at(-1);
  return last !== undefined && last.type !== "commit" && last.type !== "rolled_back";
}

async function rollback(
  journalPath: string,
  tools: Record<string, UndoableTool>,
): Promise<string[]> {
  const undone: string[] = [];
  const begun = readJournal(journalPath).filter((e) => e.type === "begin");
  for (const entry of begun.reverse()) {
    if (entry.type !== "begin") continue;
    await tools[entry.tool].undo(entry.args, entry.before);
    undone.push(entry.tool);
  }
  append(journalPath, { type: "rolled_back" });
  return undone;
}

/** Run the steps in order. If one throws, undo what was begun, newest first, and rethrow. */
export async function runSteps(
  journalPath: string,
  tools: Record<string, UndoableTool>,
  steps: Step[],
): Promise<void> {
  const existing = readJournal(journalPath);
  if (unfinished(existing)) {
    throw new Error(`${journalPath} holds an unfinished run and needs recovery first`);
  }
  if (existing.length > 0) {
    throw new Error(`${journalPath} holds a finished run; use a new journal file`);
  }
  for (const step of steps) {
    if (!tools[step.tool]) throw new Error(`Unknown tool: ${step.tool}`);
  }
  try {
    for (const [index, step] of steps.entries()) {
      const tool = tools[step.tool];
      const before = tool.snapshot?.(step.args) ?? null;
      append(journalPath, { type: "begin", index, tool: step.tool, args: step.args, before });
      await tool.do(step.args);
      append(journalPath, { type: "done", index });
    }
  } catch (e) {
    await rollback(journalPath, tools);
    throw e;
  }
  append(journalPath, { type: "commit" });
}

/** Call at startup. Undoes a run that a kill left half-applied; does nothing otherwise. */
export async function recover(
  journalPath: string,
  tools: Record<string, UndoableTool>,
): Promise<{ status: "clean" | "rolled_back"; undone: string[] }> {
  if (!unfinished(readJournal(journalPath))) return { status: "clean", undone: [] };
  return { status: "rolled_back", undone: await rollback(journalPath, tools) };
}
