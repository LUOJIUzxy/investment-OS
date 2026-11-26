/**
 * A mini swarm: one coordinator, any number of workers and one verifier.
 * No role calls another. Each one reads the shared log, works out the state
 * of every task from the entries alone, and appends what it does next.
 *
 * Because anyone can append anything, the rules live on the reading side:
 *  - only the coordinator's `task` entries create work;
 *  - the first `claim` for a task wins, and only that worker's result counts;
 *  - only the verifier's `verdict` entries count.
 */
import type { SharedLog } from "./sharedLog";

export const COORDINATOR = "coordinator";
export const VERIFIER = "verifier";

export interface SwarmTask<P> {
  id: string;
  payload: P;
}

/** The seam for a worker model: one attempt at one task, answered as text. */
export type Solve<P> = (task: SwarmTask<P> & { attempt: number }) => string;

export interface SwarmConfig<P> {
  tasks: SwarmTask<P>[];
  workers: Record<string, Solve<P>>;
  /** The seam for the verifier model. */
  check(task: SwarmTask<P>, value: string): { ok: boolean; reason?: string };
  combine(values: string[]): string;
  /** Attempts per task before the coordinator gives up on it. */
  maxAttempts?: number;
}

interface Slot<P> {
  taskId: string;
  attempt: number;
  payload: P;
  claimedBy?: string;
  value?: string;
  verdict?: { ok: boolean };
}

/** The state of every task attempt, derived from the log and nothing else. */
function view<P>(log: SharedLog): Slot<P>[] {
  const slots: Slot<P>[] = [];
  const find = (data: Record<string, unknown>) =>
    slots.find((s) => s.taskId === data.taskId && s.attempt === data.attempt);
  for (const entry of log.read()) {
    if (entry.type === "task" && entry.from === COORDINATOR) {
      slots.push({
        taskId: String(entry.data.taskId),
        attempt: Number(entry.data.attempt),
        payload: entry.data.payload as P,
      });
      continue;
    }
    const slot = find(entry.data);
    if (!slot) continue;
    if (entry.type === "claim") slot.claimedBy ??= entry.from;
    if (entry.type === "result" && entry.from === slot.claimedBy) slot.value ??= String(entry.data.value);
    if (entry.type === "verdict" && entry.from === VERIFIER) slot.verdict ??= { ok: entry.data.ok === true };
  }
  return slots;
}

/** Post the tasks; repost one whose result was rejected; close out when nothing is left. */
export function coordinatorStep<P>(log: SharedLog, config: SwarmConfig<P>): void {
  const maxAttempts = config.maxAttempts ?? 3;
  const slots = view<P>(log);
  if (slots.length === 0) {
    for (const task of config.tasks) {
      log.append(COORDINATOR, "task", { taskId: task.id, attempt: 1, payload: task.payload });
    }
    return;
  }
  if (log.read().some((e) => e.type === "done" && e.from === COORDINATOR)) return;

  const latest = config.tasks.map((task) => slots.filter((s) => s.taskId === task.id).at(-1)!);
  let reposted = false;
  for (const slot of latest) {
    if (slot.verdict?.ok === false && slot.attempt < maxAttempts) {
      log.append(COORDINATOR, "task", {
        taskId: slot.taskId,
        attempt: slot.attempt + 1,
        payload: slot.payload,
      });
      reposted = true;
    }
  }
  if (reposted || latest.some((slot) => !slot.verdict)) return;

  const failed = latest.filter((slot) => !slot.verdict?.ok).map((slot) => slot.taskId);
  log.append(COORDINATOR, "done", {
    answer: failed.length ? null : config.combine(latest.map((slot) => slot.value!)),
    failed,
  });
}

/** One action per step: finish the task this worker holds, or else claim an open one. */
export function workerStep<P>(log: SharedLog, name: string, solve: Solve<P>): void {
  const slots = view<P>(log);
  const mine = slots.find((s) => s.claimedBy === name && s.value === undefined);
  if (mine) {
    const value = solve({ id: mine.taskId, payload: mine.payload, attempt: mine.attempt });
    log.append(name, "result", { taskId: mine.taskId, attempt: mine.attempt, value });
    return;
  }
  const open = slots.find((s) => !s.claimedBy);
  if (open) log.append(name, "claim", { taskId: open.taskId, attempt: open.attempt });
}

/** Judge every result that has no verdict yet. */
export function verifierStep<P>(log: SharedLog, config: SwarmConfig<P>): void {
  for (const slot of view<P>(log)) {
    if (slot.value === undefined || slot.verdict) continue;
    const verdict = config.check({ id: slot.taskId, payload: slot.payload }, slot.value);
    log.append(VERIFIER, "verdict", {
      taskId: slot.taskId,
      attempt: slot.attempt,
      ok: verdict.ok,
      ...(verdict.reason ? { reason: verdict.reason } : {}),
    });
  }
}

/** Give each role one step per round until the coordinator writes `done`. */
export async function runSwarm<P>(
  log: SharedLog,
  config: SwarmConfig<P>,
  maxRounds = 30,
): Promise<{ answer: string | null; rounds: number }> {
  for (let rounds = 1; rounds <= maxRounds; rounds++) {
    coordinatorStep(log, config);
    const done = log.read().find((e) => e.type === "done" && e.from === COORDINATOR);
    if (done) return { answer: (done.data.answer as string | null) ?? null, rounds };
    for (const [name, solve] of Object.entries(config.workers)) workerStep(log, name, solve);
    verifierStep(log, config);
  }
  throw new Error(`Swarm did not finish within ${maxRounds} rounds`);
}
