// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { SharedLog } from "./sharedLog";
import { runSwarm, workerStep, verifierStep, coordinatorStep, type SwarmConfig } from "./swarm";

let logPath: string;
let log: SharedLog;
beforeEach(() => {
  logPath = path.join(mkdtempSync(path.join(tmpdir(), "swarm-")), "log.jsonl");
  log = new SharedLog(logPath);
});

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
const tasks = [
  { id: "t1", payload: [1, 2, 3] },
  { id: "t2", payload: [10, 20] },
];
/** worker-b is off by one the first time it is asked. */
function config(): SwarmConfig<number[]> {
  let bCalls = 0;
  return {
    tasks,
    workers: {
      "worker-a": (task) => String(sum(task.payload)),
      "worker-b": (task) => String(sum(task.payload) + (bCalls++ === 0 ? 1 : 0)),
    },
    check: (task, value) =>
      Number(value) === sum(task.payload)
        ? { ok: true }
        : { ok: false, reason: `expected ${sum(task.payload)}, got ${value}` },
    combine: (values) => values.join("+"),
  };
}

describe("SharedLog", () => {
  it("numbers entries and chains each one to the one before", () => {
    const a = log.append("x", "note", { n: 1 });
    const b = log.append("y", "note", { n: 2 });

    expect([a.seq, b.seq]).toEqual([1, 2]);
    expect(b.prev).toBe(a.hash);
    expect(log.read(1)).toEqual([b]);
    expect(log.verify()).toEqual({ ok: true });
  });

  it("notices an entry that was edited after the fact", () => {
    log.append("x", "note", { n: 1 });
    log.append("y", "note", { n: 2 });
    writeFileSync(logPath, readFileSync(logPath, "utf8").replace('"n":1', '"n":9'));

    expect(log.verify()).toEqual({ ok: false, seq: 1, reason: "entry 1 does not match its hash" });
  });

  it("notices an entry that was removed", () => {
    log.append("x", "note", { n: 1 });
    log.append("y", "note", { n: 2 });
    log.append("z", "note", { n: 3 });
    const lines = readFileSync(logPath, "utf8").trim().split("\n");
    writeFileSync(logPath, [lines[0], lines[2]].join("\n") + "\n");

    expect(log.verify()).toMatchObject({ ok: false, seq: 3 });
  });
});

describe("mini swarm", () => {
  it("finishes with every result verified, redoing the one the verifier rejected", async () => {
    const run = await runSwarm(log, config());

    expect(run).toEqual({ answer: "6+30", rounds: 5 });
    expect(log.read().map((e) => `${e.from}:${e.type}`)).toEqual([
      "coordinator:task",
      "coordinator:task",
      "worker-a:claim",
      "worker-b:claim",
      "worker-a:result",
      "worker-b:result",
      "verifier:verdict",
      "verifier:verdict",
      "coordinator:task",
      "worker-a:claim",
      "worker-a:result",
      "verifier:verdict",
      "coordinator:done",
    ]);
    const rejected = log.read().find((e) => e.type === "verdict" && e.data.ok === false);
    expect(rejected?.data).toEqual({ taskId: "t2", attempt: 1, ok: false, reason: "expected 30, got 31" });
    expect(log.verify()).toEqual({ ok: true });
  });

  it("when two workers claim the same task, only the first claim in the log does the work", () => {
    const c = config();
    coordinatorStep(log, c);
    log.append("worker-b", "claim", { taskId: "t1", attempt: 1 });
    log.append("worker-a", "claim", { taskId: "t1", attempt: 1 });

    workerStep(log, "worker-a", c.workers["worker-a"]);
    workerStep(log, "worker-b", c.workers["worker-b"]);

    const results = log.read().filter((e) => e.type === "result");
    expect(results.map((e) => [e.from, e.data.taskId])).toEqual([["worker-b", "t1"]]);
    // worker-a moved on to the task nobody held.
    expect(log.read().at(-2)).toMatchObject({ from: "worker-a", type: "claim", data: { taskId: "t2" } });
  });

  it("ignores a verdict that did not come from the verifier", async () => {
    const c = config();
    coordinatorStep(log, c);
    log.append("worker-b", "claim", { taskId: "t2", attempt: 1 });
    log.append("worker-b", "result", { taskId: "t2", attempt: 1, value: "31" });
    log.append("worker-b", "verdict", { taskId: "t2", attempt: 1, ok: true });

    verifierStep(log, c);

    const verdicts = log.read().filter((e) => e.type === "verdict" && e.from === "verifier");
    expect(verdicts.map((e) => e.data.ok)).toEqual([false]);
    coordinatorStep(log, c);
    expect(log.read().at(-1)).toMatchObject({ type: "task", data: { taskId: "t2", attempt: 2 } });
  });

  it("gives up on a task after three rejected attempts and says which", async () => {
    const c = config();
    c.workers = { "worker-a": () => "wrong" };

    const run = await runSwarm(log, c);

    expect(run.answer).toBeNull();
    expect(log.read().at(-1)).toMatchObject({ type: "done", data: { answer: null, failed: ["t1", "t2"] } });
  });
});
