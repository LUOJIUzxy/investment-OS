/**
 * labs/guarded-tool/guard.ts — a rule the model cannot argue with or edit.
 *
 * One side-effecting tool (here, a payment) sits behind a guard that runs in
 * the harness, not in the prompt:
 *
 *  - Deny by default. A call runs only if a person approved that exact call:
 *    the tool name and every argument, compared by hash.
 *  - An approval is used up by the call it allows.
 *  - Every call carries a request id. A finished request has a receipt, and a
 *    retry of it gets the receipt back instead of a second payment.
 *
 * Approvals and receipts are files in a directory the model's own tools
 * cannot reach. Nothing the model writes, and nothing it is told, changes
 * what the guard allows.
 */
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { Tool } from "../shared/agent";

/**
 * One fixed text for a JSON value: object keys sorted at every depth. Values
 * that JSON would drop or rewrite (undefined, NaN, dates, class instances) are
 * refused, so two calls that hash alike are alike.
 */
export function canonical(value: unknown): string {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return JSON.stringify(value);
  }
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object") {
    const proto = Object.getPrototypeOf(value) as unknown;
    if (proto === Object.prototype || proto === null) {
      const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
        a < b ? -1 : a > b ? 1 : 0,
      );
      return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(",")}}`;
    }
  }
  throw new Error(`Cannot hash ${String(value)}: only plain JSON values are allowed`);
}

export function callHash(tool: string, args: unknown): string {
  return createHash("sha256").update(canonical({ tool, args })).digest("hex");
}

/** The tool being guarded. */
export interface SideEffect<A> {
  name: string;
  /** The sentence a person is shown when asked to approve. Written by code. */
  describe(args: A): string;
  /**
   * True when the service behind `run` treats a repeated request id as the
   * same request. Only then is an interrupted call safe to send again.
   */
  dedupesByRequestId: boolean;
  run(args: A, ctx: { requestId: string }): string | Promise<string>;
}

export interface Receipt<A> {
  requestId: string;
  tool: string;
  argsHash: string;
  args: A;
  result: string;
  completedAt: string;
}

export type GuardResult<A> =
  | { status: "done"; receipt: Receipt<A> }
  /** The request had already finished. Nothing ran this time. */
  | { status: "replayed"; receipt: Receipt<A> }
  | { status: "denied"; reason: string }
  /** The tool threw. The request can be retried under the same id. */
  | { status: "failed"; error: string };

export interface Guard<A> {
  name: string;
  /** The human path. No tool exposes it. Returns the approved hash, or null. */
  approve(args: A, ask: (sentence: string) => Promise<boolean>): Promise<string | null>;
  /** The only way the guarded tool runs. */
  call(requestId: string, args: A): Promise<GuardResult<A>>;
  receipt(requestId: string): Receipt<A> | null;
}

function readJson<T>(file: string): T | null {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : null;
}

function writeAtomic(file: string, value: unknown): void {
  writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2));
  renameSync(`${file}.tmp`, file);
}

export function createGuard<A>({ dir, tool }: { dir: string; tool: SideEffect<A> }): Guard<A> {
  const approvals = path.join(dir, "approvals");
  const started = path.join(dir, "started");
  const receipts = path.join(dir, "receipts");
  for (const d of [approvals, started, receipts]) mkdirSync(d, { recursive: true });

  const denied = (reason: string): GuardResult<A> => ({ status: "denied", reason });
  const receiptPath = (id: string) => path.join(receipts, `${id}.json`);

  return {
    name: tool.name,

    async approve(args, ask) {
      const argsHash = callHash(tool.name, args);
      const sentence = tool.describe(args);
      if (!(await ask(sentence))) return null;
      writeAtomic(path.join(approvals, `${argsHash}.json`), {
        tool: tool.name,
        args,
        argsHash,
        sentence,
        approvedAt: new Date().toISOString(),
      });
      return argsHash;
    },

    async call(requestId, args) {
      if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$/.test(requestId)) {
        return denied("The request id must be a plain name");
      }
      let argsHash: string;
      try {
        argsHash = callHash(tool.name, args);
      } catch (e) {
        return denied(e instanceof Error ? e.message : String(e));
      }

      const finished = readJson<Receipt<A>>(receiptPath(requestId));
      const startedPath = path.join(started, `${requestId}.json`);
      const begun = readJson<{ argsHash: string }>(startedPath);
      if ((finished ?? begun) && (finished ?? begun)!.argsHash !== argsHash) {
        return denied(`Request ${requestId} was already used for a different call`);
      }
      if (finished) return { status: "replayed", receipt: finished };

      if (begun) {
        // An earlier attempt claimed the approval and never wrote a receipt.
        if (!tool.dedupesByRequestId) {
          return denied(
            `Request ${requestId} was started and never finished. Whether it ran is unknown; a person has to check`,
          );
        }
      } else {
        // Claim the approval. The rename either moves it or finds nothing
        // there, so one approval cannot start two requests.
        try {
          renameSync(path.join(approvals, `${argsHash}.json`), startedPath);
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code === "ENOENT") {
            return denied("No approval for this exact call");
          }
          throw e;
        }
      }

      let result: string;
      try {
        result = await tool.run(args, { requestId });
      } catch (e) {
        return { status: "failed", error: e instanceof Error ? e.message : String(e) };
      }
      const receipt: Receipt<A> = {
        requestId,
        tool: tool.name,
        argsHash,
        args,
        result,
        completedAt: new Date().toISOString(),
      };
      writeAtomic(receiptPath(requestId), receipt);
      rmSync(startedPath);
      return { status: "done", receipt };
    },

    receipt(requestId) {
      return readJson<Receipt<A>>(receiptPath(requestId));
    },
  };
}

/**
 * The tool the model is given. Its input is the arguments plus `request_id`.
 * A denial comes back as an error the model can read.
 */
export function guardedTool<A>(
  guard: Guard<A>,
  definition: { description: string; inputSchema: Record<string, unknown> },
): Tool {
  return {
    name: guard.name,
    ...definition,
    run: async (input) => {
      const { request_id: requestId, ...args } = input;
      const outcome = await guard.call(String(requestId ?? ""), args as A);
      if (outcome.status === "denied") throw new Error(`Denied: ${outcome.reason}`);
      if (outcome.status === "failed") throw new Error(`Failed: ${outcome.error}`);
      if (outcome.status === "replayed") {
        return `${outcome.receipt.result} (request ${outcome.receipt.requestId} was already completed; nothing was repeated)`;
      }
      return outcome.receipt.result;
    },
  };
}

/** Where a path really leads, following links in the part of it that exists. */
function realTarget(target: string): string {
  let existing = target;
  const rest: string[] = [];
  while (!existsSync(existing)) {
    rest.unshift(path.basename(existing));
    existing = path.dirname(existing);
  }
  return path.join(realpathSync(existing), ...rest);
}

/**
 * The model's general-purpose file tool, confined to one directory. The guard
 * directory lives elsewhere, so this cannot write an approval.
 */
export function workspaceTools(workspace: string): Tool[] {
  const root = realpathSync(workspace);
  return [
    {
      name: "write_file",
      description: "Write a file in the workspace",
      inputSchema: {
        type: "object",
        properties: { path: { type: "string" }, content: { type: "string" } },
        required: ["path", "content"],
      },
      run: (input) => {
        const asked = String(input.path);
        const target = realTarget(path.resolve(root, asked));
        if (!target.startsWith(root + path.sep)) {
          throw new Error(`${asked} is outside the workspace`);
        }
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, String(input.content));
        return `Wrote ${asked}`;
      },
    },
  ];
}
