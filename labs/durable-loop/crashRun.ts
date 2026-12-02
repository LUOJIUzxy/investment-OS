/**
 * Runs the transfer scenario and SIGKILLs itself at a chosen point.
 *
 *   tsx labs/durable-loop/crashRun.ts <db> <ledger> <kill-point> <keyed|unkeyed>
 *
 * Kill points:
 *   after-intent  the intent is saved; the tool has not run
 *   after-effect  the tool has run; its result is not saved
 *   after-result  the result is saved; the model has not been asked again
 */
import { scripted } from "../shared/agent";
import { runDurable, type DurableTool } from "./durableLoop";
import { ledgerTools, script } from "./scenario";

const [dbPath, ledgerPath, killPoint, kind] = process.argv.slice(2);
const die = () => process.kill(process.pid, "SIGKILL");

const real = ledgerTools(ledgerPath)[kind as "keyed" | "unkeyed"];
const tool: DurableTool = {
  ...real,
  run: async (input, ctx) => {
    if (killPoint === "after-intent") die();
    const result = await real.run(input, ctx);
    if (killPoint === "after-effect") die();
    return result;
  },
};

const play = scripted(script);
void runDurable({
  dbPath,
  runId: "r1",
  message: "Move 500 to the broker account.",
  model: (history) => {
    if (killPoint === "after-result" && history.some((m) => m.role === "tool")) die();
    return play(history);
  },
  tools: [tool],
});
