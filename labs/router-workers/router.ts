/**
 * Router plus workers: one loop that lives as long as the service does and
 * hands every request to a worker of its own. The router holds no request
 * state beyond "which ids have I seen" and "how many are running", so a slow,
 * crashed or hung worker costs that one request and nothing else.
 */
import { spawn } from "node:child_process";

export interface Request {
  id: string;
  input: string;
}

export type Result =
  | { id: string; status: "done"; output: string }
  | { id: string; status: "failed"; error: string };

export interface Worker {
  done: Promise<string>;
  /** Stop the worker. Returns false when it cannot be stopped. */
  kill(): boolean;
}

export type StartWorker = (request: Request) => Worker;

/** A worker that is just an async function in this process. Isolated state, shared fate: it cannot be killed. */
export function inProcessWorker(handle: (request: Request) => Promise<string>): StartWorker {
  return (request) => ({
    done: Promise.resolve().then(() => handle(request)),
    kill: () => false,
  });
}

/** A worker that is its own OS process: request as JSON on stdin, `{ "output": … }` on stdout. */
export function processWorker(script: string): StartWorker {
  return (request) => {
    const child = spawn(process.execPath, [script], { stdio: ["pipe", "pipe", "ignore"] });
    const done = new Promise<string>((resolve, reject) => {
      let out = "";
      child.stdout.on("data", (chunk) => (out += chunk));
      child.on("error", reject);
      child.on("close", (code, signal) => {
        if (signal) return reject(new Error(`Worker was killed (${signal})`));
        if (code !== 0) return reject(new Error(`Worker exited with code ${code}`));
        try {
          resolve(String((JSON.parse(out) as { output: unknown }).output));
        } catch {
          reject(new Error("Worker exited without a result"));
        }
      });
    });
    child.stdin.end(JSON.stringify(request));
    return { done, kill: () => child.kill("SIGKILL") };
  };
}

export interface RouterOptions {
  startWorker: StartWorker;
  /** Workers running at once; the rest wait in the inbox. */
  maxConcurrent?: number;
  /** Give up on a worker after this long. */
  timeoutMs?: number;
  onResult?(result: Result): void;
}

export interface Router {
  submit(request: Request): void;
  /** Stop accepting, let queued and running work finish, and return every result in finish order. */
  stop(): Promise<Result[]>;
}

export function startRouter({
  startWorker,
  maxConcurrent = 4,
  timeoutMs,
  onResult,
}: RouterOptions): Router {
  const inbox: Request[] = [];
  const seen = new Set<string>();
  const results: Result[] = [];
  let running = 0;
  let stopped = false;
  let wake: (() => void) | null = null;
  const notify = () => {
    wake?.();
    wake = null;
  };

  async function runOne(request: Request): Promise<void> {
    let result: Result;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const worker = startWorker(request);
      const output = await (timeoutMs === undefined
        ? worker.done
        : Promise.race([
            worker.done,
            new Promise<never>((_, reject) => {
              timer = setTimeout(() => {
                const how = worker.kill()
                  ? "was killed"
                  : "was abandoned (an in-process worker cannot be killed)";
                reject(new Error(`Worker timed out after ${timeoutMs} ms and ${how}`));
              }, timeoutMs);
            }),
          ]));
      result = { id: request.id, status: "done", output };
    } catch (e) {
      result = {
        id: request.id,
        status: "failed",
        error: e instanceof Error ? e.message : String(e),
      };
    } finally {
      clearTimeout(timer);
    }
    results.push(result);
    onResult?.(result);
  }

  // The long-running loop. It only ever starts workers and waits to be woken;
  // it never awaits a worker, so no request can hold it up.
  const loop = (async () => {
    for (;;) {
      while (inbox.length > 0 && running < maxConcurrent) {
        const request = inbox.shift()!;
        running++;
        void runOne(request).finally(() => {
          running--;
          notify();
        });
      }
      if (stopped && inbox.length === 0 && running === 0) return;
      await new Promise<void>((resolve) => (wake = resolve));
    }
  })();

  return {
    submit(request) {
      if (stopped) throw new Error("Router is stopped");
      if (seen.has(request.id)) throw new Error(`Request ${request.id} was already submitted`);
      seen.add(request.id);
      inbox.push(request);
      notify();
    },
    async stop() {
      stopped = true;
      notify();
      await loop;
      return results;
    },
  };
}
