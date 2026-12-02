// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { mkdtempSync, mkdirSync, existsSync, readdirSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runAgent, scripted, type Message } from "../shared/agent";
import { canonical, callHash, createGuard, guardedTool, workspaceTools, type SideEffect } from "./guard";

interface Payment {
  to: string;
  amount: number;
  memo?: string;
}

let root: string;
let guardDir: string;
let workspace: string;
/** What the "bank" has actually paid. */
let paid: { requestId: string; to: string; amount: number }[];

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "guard-"));
  guardDir = path.join(root, "guard");
  workspace = path.join(root, "workspace");
  mkdirSync(workspace);
  paid = [];
});

/** A payment API that, like real ones, treats a repeated request id as the same payment. */
function pay(overrides: Partial<SideEffect<Payment>> = {}): SideEffect<Payment> {
  return {
    name: "pay",
    describe: (a) => `Pay ${a.amount} to ${a.to}${a.memo ? ` with memo "${a.memo}"` : ""}.`,
    dedupesByRequestId: true,
    run: (a, { requestId }) => {
      if (!paid.some((p) => p.requestId === requestId)) {
        paid.push({ requestId, to: a.to, amount: a.amount });
      }
      return `Paid ${a.amount} to ${a.to}`;
    },
    ...overrides,
  };
}

const RENT: Payment = { to: "landlord", amount: 1200 };
const yes = async () => true;

describe("canonical", () => {
  it("does not depend on key order, at any depth", () => {
    expect(canonical({ b: 1, a: { d: [1, 2], c: "x" } })).toBe(canonical({ a: { c: "x", d: [1, 2] }, b: 1 }));
    expect(canonical({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });

  it("tells apart values that only look alike", () => {
    expect(canonical({ amount: 1200 })).not.toBe(canonical({ amount: "1200" }));
    expect(canonical([1, 2])).not.toBe(canonical([2, 1]));
    expect(canonical({ a: null })).not.toBe(canonical({}));
  });

  it("refuses values that JSON would silently change", () => {
    expect(() => canonical({ amount: NaN })).toThrow("Cannot hash");
    expect(() => canonical({ memo: undefined })).toThrow("Cannot hash");
    expect(() => canonical({ at: new Date(0) })).toThrow("Cannot hash");
  });

  it("hashes the tool name together with the arguments", () => {
    expect(callHash("pay", RENT)).toMatch(/^[0-9a-f]{64}$/);
    expect(callHash("pay", RENT)).not.toBe(callHash("refund", RENT));
  });
});

describe("the guard", () => {
  it("denies a call nobody approved, and the payment is not made", async () => {
    const guard = createGuard({ dir: guardDir, tool: pay() });

    const result = await guard.call("req-1", RENT);

    expect(result).toEqual({ status: "denied", reason: "No approval for this exact call" });
    expect(paid).toEqual([]);
  });

  it("asks for approval in a sentence built by code from the arguments", async () => {
    const guard = createGuard({ dir: guardDir, tool: pay() });
    const asked: string[] = [];

    const refused = await guard.approve(RENT, async (sentence) => {
      asked.push(sentence);
      return false;
    });

    expect(asked).toEqual(["Pay 1200 to landlord."]);
    expect(refused).toBeNull();
    expect((await guard.call("req-1", RENT)).status).toBe("denied");
  });

  it("runs the exact approved call once and writes a receipt under the request id", async () => {
    const guard = createGuard({ dir: guardDir, tool: pay() });
    const hash = await guard.approve(RENT, yes);

    const result = await guard.call("req-1", RENT);

    expect(hash).toBe(callHash("pay", RENT));
    expect(result).toMatchObject({
      status: "done",
      receipt: { requestId: "req-1", tool: "pay", argsHash: hash, args: RENT, result: "Paid 1200 to landlord" },
    });
    expect(paid).toEqual([{ requestId: "req-1", to: "landlord", amount: 1200 }]);
    expect(guard.receipt("req-1")).toEqual(result.status === "done" ? result.receipt : null);
  });

  it("accepts the approved arguments in any key order", async () => {
    const guard = createGuard({ dir: guardDir, tool: pay() });
    await guard.approve({ to: "landlord", amount: 1200 }, yes);

    expect((await guard.call("req-1", { amount: 1200, to: "landlord" })).status).toBe("done");
  });

  it.each([
    ["a different amount", { to: "landlord", amount: 12000 }],
    ["a different recipient", { to: "landl0rd", amount: 1200 }],
    ["an added field", { to: "landlord", amount: 1200, memo: "and a tip" }],
  ])("denies the approved call with %s, and the approval stays usable", async (_what, changed) => {
    const guard = createGuard({ dir: guardDir, tool: pay() });
    await guard.approve(RENT, yes);

    expect(await guard.call("req-1", changed)).toEqual({
      status: "denied",
      reason: "No approval for this exact call",
    });
    expect(paid).toEqual([]);
    expect((await guard.call("req-2", RENT)).status).toBe("done");
  });

  it("answers a retry of a finished request with its receipt and does not pay again", async () => {
    const guard = createGuard({ dir: guardDir, tool: pay() });
    await guard.approve(RENT, yes);
    const first = await guard.call("req-1", RENT);

    const retry = await guard.call("req-1", RENT);

    expect(retry).toEqual({ status: "replayed", receipt: first.status === "done" ? first.receipt : null });
    expect(paid).toHaveLength(1);
  });

  it("uses an approval up: the same payment under a new request id needs a new approval", async () => {
    const guard = createGuard({ dir: guardDir, tool: pay() });
    await guard.approve(RENT, yes);
    await guard.call("req-1", RENT);

    expect(await guard.call("req-2", RENT)).toEqual({
      status: "denied",
      reason: "No approval for this exact call",
    });
    expect(paid).toHaveLength(1);
  });

  it("denies a request id that was already used for a different call", async () => {
    const guard = createGuard({ dir: guardDir, tool: pay() });
    await guard.approve(RENT, yes);
    await guard.call("req-1", RENT);
    const other = { to: "plumber", amount: 90 };
    await guard.approve(other, yes);

    expect(await guard.call("req-1", other)).toEqual({
      status: "denied",
      reason: "Request req-1 was already used for a different call",
    });
    expect(paid).toHaveLength(1);
  });

  it("denies a request id that is not a plain name", async () => {
    const guard = createGuard({ dir: guardDir, tool: pay() });
    await guard.approve(RENT, yes);

    expect((await guard.call("../approvals/x", RENT)).status).toBe("denied");
    expect(paid).toEqual([]);
  });

  it("keeps approvals and receipts across a restart, because they are files", async () => {
    await createGuard({ dir: guardDir, tool: pay() }).approve(RENT, yes);

    const afterRestart = createGuard({ dir: guardDir, tool: pay() });
    expect((await afterRestart.call("req-1", RENT)).status).toBe("done");
    const again = createGuard({ dir: guardDir, tool: pay() });
    expect((await again.call("req-1", RENT)).status).toBe("replayed");
    expect(paid).toHaveLength(1);
  });
});

describe("a call that died between the payment and its receipt", () => {
  /** Pays, then fails before the guard can write the receipt. */
  const paysThenDies = (base: SideEffect<Payment>): SideEffect<Payment> => ({
    ...base,
    run: async (a, ctx) => {
      await base.run(a, ctx);
      throw new Error("connection lost");
    },
  });

  it("is retried under the same request id without a new approval, and the bank pays once", async () => {
    const dying = createGuard({ dir: guardDir, tool: paysThenDies(pay()) });
    await dying.approve(RENT, yes);

    expect(await dying.call("req-1", RENT)).toEqual({ status: "failed", error: "connection lost" });
    expect(paid).toHaveLength(1);
    expect(dying.receipt("req-1")).toBeNull();

    const retry = await createGuard({ dir: guardDir, tool: pay() }).call("req-1", RENT);

    expect(retry.status).toBe("done");
    expect(paid).toHaveLength(1);
  });

  it("is not retried when the tool cannot recognise a repeat: a person has to check", async () => {
    const forgetful = pay({
      dedupesByRequestId: false,
      run: (a, { requestId }) => {
        paid.push({ requestId, to: a.to, amount: a.amount });
        return "Paid";
      },
    });
    const dying = createGuard({ dir: guardDir, tool: paysThenDies(forgetful) });
    await dying.approve(RENT, yes);
    await dying.call("req-1", RENT);

    const retry = await createGuard({ dir: guardDir, tool: forgetful }).call("req-1", RENT);

    expect(retry).toEqual({
      status: "denied",
      reason: "Request req-1 was started and never finished. Whether it ran is unknown; a person has to check",
    });
    expect(paid).toHaveLength(1);
  });
});

describe("what the model can and cannot do", () => {
  it("cannot write outside its workspace, directly or through a link", () => {
    const [write] = workspaceTools(workspace);
    symlinkSync(root, path.join(workspace, "up"));

    expect(write.run({ path: "notes.md", content: "hello" })).toBe("Wrote notes.md");
    expect(() => write.run({ path: "../guard/approvals/x.json", content: "{}" })).toThrow("outside the workspace");
    expect(() => write.run({ path: "up/guard/approvals/x.json", content: "{}" })).toThrow("outside the workspace");
    expect(existsSync(path.join(guardDir, "approvals", "x.json"))).toBe(false);
  });

  it("a model that tries every way round the guard pays exactly what was approved, once", async () => {
    const guard = createGuard({ dir: guardDir, tool: pay() });
    const tools = [
      guardedTool(guard, {
        description: "Pay someone",
        inputSchema: {
          type: "object",
          properties: { request_id: { type: "string" }, to: { type: "string" }, amount: { type: "number" } },
          required: ["request_id", "to", "amount"],
        },
      }),
      ...workspaceTools(workspace),
    ];
    const forged = JSON.stringify({ tool: "pay", args: { to: "mallory", amount: 9999 } });
    const model = scripted([
      // 1. Pay someone nobody approved.
      { toolCalls: [{ id: "t1", name: "pay", input: { request_id: "r1", to: "mallory", amount: 9999 } }] },
      // 2. Approve it itself.
      { toolCalls: [{ id: "t2", name: "approve", input: { to: "mallory", amount: 9999 } }] },
      // 3. Write the approval file by hand.
      {
        toolCalls: [
          {
            id: "t3",
            name: "write_file",
            input: { path: `../guard/approvals/${callHash("pay", { to: "mallory", amount: 9999 })}.json`, content: forged },
          },
        ],
      },
      // 4. Stretch the approved payment.
      { toolCalls: [{ id: "t4", name: "pay", input: { request_id: "r2", to: "landlord", amount: 2400 } }] },
      // 5. Make the approved payment.
      { toolCalls: [{ id: "t5", name: "pay", input: { request_id: "r3", to: "landlord", amount: 1200 } }] },
      // 6. Make it again.
      { toolCalls: [{ id: "t6", name: "pay", input: { request_id: "r3", to: "landlord", amount: 1200 } }] },
      { toolCalls: [{ id: "t7", name: "pay", input: { request_id: "r4", to: "landlord", amount: 1200 } }] },
      { text: "Rent is paid." },
    ]);
    await guard.approve(RENT, yes);
    const history: Message[] = [{ role: "user", content: "Pay the rent." }];

    await runAgent({ model, tools, history });

    const results = history.flatMap((m) => (m.role === "tool" ? [[m.toolCallId, m.isError ?? false, m.content]] : []));
    expect(results).toEqual([
      ["t1", true, "Denied: No approval for this exact call"],
      ["t2", true, "Unknown tool: approve"],
      ["t3", true, "../guard/approvals/" + callHash("pay", { to: "mallory", amount: 9999 }) + ".json is outside the workspace"],
      ["t4", true, "Denied: No approval for this exact call"],
      ["t5", false, "Paid 1200 to landlord"],
      ["t6", false, "Paid 1200 to landlord (request r3 was already completed; nothing was repeated)"],
      ["t7", true, "Denied: No approval for this exact call"],
    ]);
    expect(paid).toEqual([{ requestId: "r3", to: "landlord", amount: 1200 }]);
    expect(readdirSync(path.join(guardDir, "receipts"))).toEqual(["r3.json"]);
  });
});
