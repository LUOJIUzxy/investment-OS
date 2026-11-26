/**
 * Script mode: one `run_script` tool in place of many tool calls. The model
 * writes JavaScript; the script calls the existing tools as async functions,
 * loops and filters in code, and only what it returns goes back into the
 * model's context. Thirty intermediate results never reach the model at all.
 *
 * The script runs in a worker thread, so a script that never yields can still
 * be stopped, and inside a bare `vm` context, so `require`, `process` and
 * `fetch` are not in scope. That is tidiness, not a security boundary: `vm`
 * is escapable, and a script that wants out can get out. Do not run code from
 * a model you would not let run on this machine.
 */
import { Worker } from "node:worker_threads";
import type { Tool } from "../shared/agent";

const WORKER = `
const { parentPort, workerData } = require("node:worker_threads");
const vm = require("node:vm");

let nextId = 0;
const waiting = new Map();
parentPort.on("message", (m) => {
  const w = waiting.get(m.id);
  waiting.delete(m.id);
  if (m.error !== undefined) w.reject(new Error(m.error));
  else w.resolve(m.value);
});

const tools = {};
for (const name of workerData.toolNames) {
  tools[name] = (input) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      waiting.set(id, { resolve, reject });
      parentPort.postMessage({ type: "call", id, name, input: input === undefined ? {} : input });
    });
}

const logs = [];
const show = (x) => (typeof x === "string" ? x : JSON.stringify(x));
const context = vm.createContext({ tools, console: { log: (...args) => logs.push(args.map(show).join(" ")) } });

(async () => {
  try {
    const value = await vm.runInContext("(async () => {" + workerData.code + "\\n})()", context);
    parentPort.postMessage({ type: "done", json: JSON.stringify(value === undefined ? null : value), logs });
  } catch (e) {
    parentPort.postMessage({ type: "failed", message: String((e && e.message) || e), logs });
  }
})();
`;

export interface RunScriptOptions {
  timeoutMs?: number;
  /** Longest output returned to the model. */
  maxOutputChars?: number;
}

type FromWorker =
  | { type: "call"; id: number; name: string; input: Record<string, unknown> }
  | { type: "done"; json: string; logs: string[] }
  | { type: "failed"; message: string; logs: string[] };

export function makeRunScript(
  tools: Tool[],
  { timeoutMs = 5000, maxOutputChars = 4000 }: RunScriptOptions = {},
): Tool {
  const signatures = tools.map((t) => `- tools.${t.name}(input): ${t.description}`).join("\n");
  return {
    name: "run_script",
    description:
      "Run JavaScript that calls the tools below as async functions and returns a value. " +
      "Use it when a task needs several tool calls, a loop or a filter: do the work in the script and return only the answer. " +
      "The code is the body of an async function, so use `await` and `return`. `console.log` output is returned too.\n" +
      signatures,
    inputSchema: {
      type: "object",
      properties: { code: { type: "string", description: "The body of an async function." } },
      required: ["code"],
    },
    run: (input) =>
      new Promise<string>((resolve, reject) => {
        const worker = new Worker(WORKER, {
          eval: true,
          workerData: { code: String(input.code ?? ""), toolNames: tools.map((t) => t.name) },
        });
        const finish = (settle: () => void) => {
          clearTimeout(timer);
          void worker.terminate();
          settle();
        };
        const timer = setTimeout(
          () => finish(() => reject(new Error(`Script did not finish within ${timeoutMs} ms and was stopped.`))),
          timeoutMs,
        );

        worker.on("error", (e) => finish(() => reject(new Error(`Script failed: ${e.message}`))));
        worker.on("message", async (message: FromWorker) => {
          if (message.type === "call") {
            const tool = tools.find((t) => t.name === message.name);
            try {
              if (!tool) throw new Error(`Unknown tool: ${message.name}`);
              const text = await tool.run(message.input);
              let value: unknown = text;
              try {
                value = JSON.parse(text);
              } catch {
                // Not JSON: the script gets the text as it is.
              }
              worker.postMessage({ id: message.id, value });
            } catch (e) {
              worker.postMessage({ id: message.id, error: e instanceof Error ? e.message : String(e) });
            }
            return;
          }
          if (message.type === "failed") {
            return finish(() => reject(new Error(`Script failed: ${message.message}`)));
          }
          const text = [...message.logs, `Result: ${message.json}`].join("\n");
          finish(() =>
            resolve(
              text.length <= maxOutputChars
                ? text
                : `${text.slice(0, maxOutputChars)}\n[cut: the script returned ${text.length} characters; return less]`,
            ),
          );
        });
      }),
  };
}
