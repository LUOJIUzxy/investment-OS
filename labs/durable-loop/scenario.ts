/**
 * The one task the durable-loop tests run: a transfer, then a sentence about
 * it. The "bank" is a file with one line per transfer.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import type { ModelTurn } from "../shared/agent";
import type { DurableTool } from "./durableLoop";

export const script: ModelTurn[] = [
  { toolCalls: [{ id: "c1", name: "transfer", input: { to: "broker", amount: 500 } }] },
  { text: "Transferred 500 to the broker account." },
];

export interface LedgerLine {
  key?: string;
  to: string;
  amount: number;
}

export function readLedger(ledgerPath: string): LedgerLine[] {
  if (!existsSync(ledgerPath)) return [];
  return readFileSync(ledgerPath, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as LedgerLine);
}

const definition = {
  name: "transfer",
  description: "Move money to another account",
  inputSchema: {
    type: "object",
    properties: { to: { type: "string" }, amount: { type: "number" } },
    required: ["to", "amount"],
  },
};

export function ledgerTools(ledgerPath: string): { keyed: DurableTool; unkeyed: DurableTool } {
  return {
    /** Records the key with the transfer and does nothing for a key it has seen. */
    keyed: {
      ...definition,
      replay: "keyed",
      run: (input, { key }) => {
        const to = String(input.to);
        const amount = Number(input.amount);
        if (!readLedger(ledgerPath).some((line) => line.key === key)) {
          appendFileSync(ledgerPath, JSON.stringify({ key, to, amount }) + "\n");
        }
        return `Transferred ${amount} to ${to} (ref ${key})`;
      },
    },
    /** Transfers every time it is called. */
    unkeyed: {
      ...definition,
      replay: "never",
      run: (input) => {
        const to = String(input.to);
        const amount = Number(input.amount);
        appendFileSync(ledgerPath, JSON.stringify({ to, amount }) + "\n");
        return `Transferred ${amount} to ${to}`;
      },
    },
  };
}
