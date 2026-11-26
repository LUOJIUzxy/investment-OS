// @vitest-environment node
import { describe, it, expect } from "vitest";
import path from "node:path";
import { startRouter, inProcessWorker, processWorker, type Result } from "./router";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("router plus workers", () => {
  it("gives every request its own worker and reports results as they finish", async () => {
    const order: string[] = [];
    const router = startRouter({
      startWorker: inProcessWorker(async (req) => {
        await sleep(req.input === "slow" ? 60 : 5);
        return `handled ${req.input}`;
      }),
      onResult: (r) => order.push(r.id),
    });

    router.submit({ id: "a", input: "slow" });
    router.submit({ id: "b", input: "fast" });
    const results = await router.stop();

    expect(order).toEqual(["b", "a"]);
    expect(results).toEqual([
      { id: "b", status: "done", output: "handled fast" },
      { id: "a", status: "done", output: "handled slow" },
    ]);
  });

  it("keeps serving when one worker throws", async () => {
    const router = startRouter({
      startWorker: inProcessWorker(async (req) => {
        if (req.input === "bad") throw new Error("model refused");
        return "ok";
      }),
    });

    router.submit({ id: "a", input: "bad" });
    router.submit({ id: "b", input: "good" });
    const results = await router.stop();

    expect(results).toContainEqual({ id: "a", status: "failed", error: "model refused" });
    expect(results).toContainEqual({ id: "b", status: "done", output: "ok" });
  });

  it("never runs more workers at once than maxConcurrent", async () => {
    let running = 0;
    let peak = 0;
    const router = startRouter({
      maxConcurrent: 2,
      startWorker: inProcessWorker(async () => {
        running++;
        peak = Math.max(peak, running);
        await sleep(10);
        running--;
        return "ok";
      }),
    });

    for (let i = 0; i < 6; i++) router.submit({ id: `r${i}`, input: "" });
    const results = await router.stop();

    expect(results).toHaveLength(6);
    expect(peak).toBe(2);
  });

  it("accepts requests that arrive while earlier ones are still running", async () => {
    const router = startRouter({
      startWorker: inProcessWorker(async (req) => { await sleep(20); return req.input; }),
    });

    router.submit({ id: "a", input: "first" });
    await sleep(5);
    router.submit({ id: "b", input: "second" });
    const results = await router.stop();

    expect(results.map((r) => r.id).sort()).toEqual(["a", "b"]);
  });

  it("rejects a duplicate request id and anything submitted after stop", async () => {
    const router = startRouter({ startWorker: inProcessWorker(async () => "ok") });
    router.submit({ id: "a", input: "" });

    expect(() => router.submit({ id: "a", input: "" })).toThrow("Request a was already submitted");
    await router.stop();
    expect(() => router.submit({ id: "b", input: "" })).toThrow("Router is stopped");
  });

  it("with process workers: a crash and a hang each cost one request, not the router", async () => {
    const script = path.resolve("labs/router-workers/fixtures/worker.mjs");
    const router = startRouter({ startWorker: processWorker(script), timeoutMs: 1500 });

    router.submit({ id: "ok", input: "echo hello" });
    router.submit({ id: "crash", input: "crash" });
    router.submit({ id: "hang", input: "hang" });
    const results = await router.stop();

    const byId = Object.fromEntries(results.map((r: Result) => [r.id, r]));
    expect(byId.ok).toEqual({ id: "ok", status: "done", output: "hello" });
    expect(byId.crash).toEqual({ id: "crash", status: "failed", error: "Worker exited with code 3" });
    expect(byId.hang).toEqual({ id: "hang", status: "failed", error: "Worker timed out after 1500 ms and was killed" });
  }, 15_000);
});
