/**
 * Runs three steps and SIGKILLs itself in the middle of the second: after the
 * record is created, before the journal learns the step finished.
 *
 *   tsx labs/kill-and-undo/crashRun.ts <dir>
 */
import path from "node:path";
import { runSteps } from "./journal";
import { fileTools } from "./tools";

const dir = process.argv[2];
const realCreate = fileTools.create_record.do;
const tools = {
  ...fileTools,
  create_record: {
    ...fileTools.create_record,
    do: async (args: Record<string, unknown>) => {
      await realCreate(args);
      process.kill(process.pid, "SIGKILL");
    },
  },
};

void runSteps(path.join(dir, "journal.jsonl"), tools, [
  { tool: "write_file", args: { path: path.join(dir, "plan.md"), content: "new plan" } },
  { tool: "create_record", args: { store: path.join(dir, "records.json"), id: "trade-1" } },
  { tool: "write_file", args: { path: path.join(dir, "summary.md"), content: "summary" } },
]);
