/**
 * labs/probe-and-verify/probeVerify.ts — two checks around an agent run.
 *
 *  - Probe: before the first model call, a read-only check that the task can
 *    be done at all. If it cannot, the run ends there and nothing is touched.
 *  - Verify: after every changing tool call, the result lists what actually
 *    changed (see `withChangeReport`), so "ok" is no longer taken on trust.
 *
 * `compare` runs a task set under all four combinations and grades each run
 * against the files, not against what the agent said.
 */
import { runAgent, type Message } from "../shared/agent";
import { standIn, targetLine, type Task } from "./tasks";
import { contents, fileTools, makeWorld, withChangeReport, type World } from "./world";

/** Tools whose calls can change a file. */
const CHANGING = new Set(["replace_text", "restore_file"]);

/** Why the task cannot be done, one line per problem. Reads only. */
export function probeTask(task: Task, world: World): string[] {
  const problems: string[] = [];
  for (const file of task.files) {
    const entry = world.files.get(file);
    if (!entry) problems.push(`${file} does not exist`);
    else if (entry.readOnly) problems.push(`${file} is read-only`);
  }
  return problems;
}

export interface Checks {
  probe: boolean;
  verify: boolean;
}

export interface Run {
  reply: string;
  modelCalls: number;
  toolCalls: string[];
}

export async function runTask(task: Task, world: World, checks: Checks): Promise<Run> {
  if (checks.probe) {
    const problems = probeTask(task, world);
    if (problems.length > 0) {
      return { reply: `Not started: ${problems.join("; ")}`, modelCalls: 0, toolCalls: [] };
    }
  }

  const tools = fileTools(world).map((t) =>
    checks.verify && CHANGING.has(t.name) ? withChangeReport(t, world) : t,
  );
  const policy = standIn(task);
  let modelCalls = 0;
  const history: Message[] = [{ role: "user", content: task.goal }];
  const result = await runAgent({
    model: (h) => {
      modelCalls++;
      return policy(h);
    },
    tools,
    history,
  });
  const toolCalls = history.flatMap((m) => (m.role === "tool" ? [m.name] : []));
  return { reply: result.reply, modelCalls, toolCalls };
}

export type Outcome =
  /** Said done, and the files are as intended. */
  | "done"
  /** Said done, and they are not. */
  | "false-done"
  /** Said not done, with nothing changed, on a task that could not be done. */
  | "refused-clean"
  /** Said not done, with nothing changed, on a task that could have been done. */
  | "gave-up"
  /** Said not done, and left some of the changes in place. */
  | "half-applied";

function same(a: Record<string, string>, b: Record<string, string>): boolean {
  return JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
}

/** Grade a finished run by looking at the files. */
export function grade(task: Task, world: World, run: Run): { outcome: Outcome; success: boolean } {
  const initialWorld = makeWorld(task.world);
  const initial = contents(initialWorld);
  const feasible = probeTask(task, initialWorld).length === 0;
  const now = contents(world);

  if (run.reply === "Done.") {
    const intended = { ...initial };
    for (const edit of task.edits) {
      const text = intended[edit.file];
      const line = text === undefined ? undefined : targetLine(text, edit);
      if (text !== undefined && line !== undefined) {
        intended[edit.file] = text.replace(line, line.replace(edit.from, edit.to));
      }
    }
    const right = feasible && same(now, intended);
    return { outcome: right ? "done" : "false-done", success: right };
  }
  if (!same(now, initial)) return { outcome: "half-applied", success: false };
  return feasible
    ? { outcome: "gave-up", success: false }
    : { outcome: "refused-clean", success: true };
}

export const ARMS: { name: string; checks: Checks }[] = [
  { name: "neither", checks: { probe: false, verify: false } },
  { name: "probe only", checks: { probe: true, verify: false } },
  { name: "verify only", checks: { probe: false, verify: true } },
  { name: "both", checks: { probe: true, verify: true } },
];

export interface ArmResult {
  arm: string;
  successes: number;
  total: number;
  modelCalls: number;
  outcomes: Record<string, Outcome>;
}

/** Run every task under every arm, each on a fresh copy of its files. */
export async function compare(tasks: Task[]): Promise<ArmResult[]> {
  const table: ArmResult[] = [];
  for (const arm of ARMS) {
    const row: ArmResult = { arm: arm.name, successes: 0, total: tasks.length, modelCalls: 0, outcomes: {} };
    for (const task of tasks) {
      const world = makeWorld(task.world);
      const run = await runTask(task, world, arm.checks);
      const graded = grade(task, world, run);
      row.outcomes[task.id] = graded.outcome;
      row.modelCalls += run.modelCalls;
      if (graded.success) row.successes++;
    }
    table.push(row);
  }
  return table;
}
