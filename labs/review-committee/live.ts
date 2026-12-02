/**
 * Run the committee against real models. This spends API credit.
 *
 *   npx tsx --env-file=.env labs/review-committee/live.ts [engine|portfolio|transfer] [--save <file>]
 *
 * --save writes every reviewer's findings and the aggregator's list to a JSON
 * file, so the run can be scored again later without paying for it again.
 *
 * `engine` (the default) is 396 lines with no comments, fifteen planted bugs
 * and seven decoys. `portfolio` is 126 lines with eight bugs and four decoys;
 * `transfer` is 29 lines with five bugs. A run is five model calls:
 * three reviews, one grouping, one aggregation.
 *
 * Two of the three reviews use model A and one uses model B; the aggregator
 * is model A. Override with REVIEW_MODEL_A and REVIEW_MODEL_B. A model whose
 * name starts with "claude" is called through Anthropic (ANTHROPIC_API_KEY),
 * anything else through OpenAI (OPENAI_API_KEY).
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { runCommittee, type Decoy, type Truth } from "./committee";

const MODEL_A = process.env.REVIEW_MODEL_A ?? "claude-opus-5-5";
const MODEL_B = process.env.REVIEW_MODEL_B ?? "gpt-5.6";

const isClaude = (model: string) => model.startsWith("claude");
const needed = new Set([MODEL_A, MODEL_B].map((m) => (isClaude(m) ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY")));
for (const key of needed) {
  if (!process.env[key]) {
    console.error(`${key} is not set. Run with: npx tsx --env-file=.env labs/review-committee/live.ts`);
    process.exit(2);
  }
}

const usage = { input: 0, output: 0 };

async function askClaude(model: string, prompt: string): Promise<string> {
  const response = await new Anthropic().messages.create({
    model,
    max_tokens: 4000,
    messages: [{ role: "user", content: prompt }],
  });
  usage.input += response.usage.input_tokens;
  usage.output += response.usage.output_tokens;
  const block = response.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") throw new Error(`${model} returned no text`);
  return block.text;
}

async function askOpenAI(model: string, prompt: string): Promise<string> {
  const response = await new OpenAI().chat.completions.create({
    model,
    messages: [{ role: "user", content: prompt }],
  });
  usage.input += response.usage?.prompt_tokens ?? 0;
  usage.output += response.usage?.completion_tokens ?? 0;
  const content = response.choices[0]?.message?.content;
  if (!content) throw new Error(`${model} returned no text`);
  return content;
}

const asker = (model: string) => (prompt: string) =>
  isClaude(model) ? askClaude(model, prompt) : askOpenAI(model, prompt);
const askA = asker(MODEL_A);
const askB = asker(MODEL_B);

const FIXTURES: Record<string, [code: string, key: string]> = {
  engine: ["engine.ts", "engine.truth.json"],
  portfolio: ["portfolio.ts", "portfolio.truth.json"],
  transfer: ["transfer.ts.txt", "transfer.truth.json"],
};
const args = process.argv.slice(2);
const saveFlag = args.indexOf("--save");
const savePath = saveFlag === -1 ? undefined : args[saveFlag + 1];
const fixture = args.find((a, i) => !a.startsWith("--") && (saveFlag === -1 || i !== saveFlag + 1)) ?? "engine";
if (!FIXTURES[fixture]) {
  console.error(`Unknown fixture "${fixture}". Use one of: ${Object.keys(FIXTURES).join(", ")}`);
  process.exit(2);
}
const fixtures = path.join(path.dirname(path.resolve(process.argv[1])), "fixtures");
const code = readFileSync(path.join(fixtures, FIXTURES[fixture][0]), "utf8");
const key = JSON.parse(readFileSync(path.join(fixtures, FIXTURES[fixture][1]), "utf8")) as {
  bugs: Truth[];
  decoys: Decoy[];
};
let calls = 0;
const counted = (ask: (prompt: string) => Promise<string>) => (prompt: string) => {
  calls++;
  return ask(prompt);
};

void runCommittee({
  code,
  truth: key.bugs,
  decoys: key.decoys,
  reviewers: [
    { name: "A-1", model: MODEL_A, ask: counted(askA) },
    { name: "A-2", model: MODEL_A, ask: counted(askA) },
    { name: "B-1", model: MODEL_B, ask: counted(askB) },
  ],
  grouper: counted(askA),
  aggregator: counted(askA),
}).then((result) => {
  console.log(`Fixture: ${fixture}   Model A: ${MODEL_A}   Model B: ${MODEL_B}\n`);
  for (const run of result.runs) {
    console.log(`${run.reviewer} (${run.model})`);
    for (const f of run.findings) console.log(`  line ${f.line}: ${f.title}`);
  }
  if (result.unreadable.length) console.log(`\nUnreadable answers from: ${result.unreadable.join(", ")}`);
  for (const f of result.failed) console.log(`\n${f.reviewer} failed: ${f.error.replace(/sk-[\w*-]+/g, "<key>")}`);

  if (result.groupingError) console.log(`\nGrouping failed: ${result.groupingError}`);

  console.log("\nAggregator");
  for (const f of result.aggregated) console.log(`  line ${f.line}: ${f.title}`);

  const width = Math.max(...result.scores.map((s) => s.method.length));
  console.log(`\n${"method".padEnd(width)}  kept  precision  recall  missed / decoys flagged`);
  for (const s of result.scores) {
    const notes = [s.missed.join(", "), s.decoys.length ? `decoys: ${s.decoys.join(", ")}` : ""].filter(Boolean);
    console.log(
      `${s.method.padEnd(width)}  ${String(s.kept).padStart(4)}  ${s.precision.toFixed(2).padStart(9)}  ${s.recall
        .toFixed(2)
        .padStart(6)}  ${notes.join(" | ") || "-"}`,
    );
  }

  console.log("\nLines kept by each merge:");
  for (const s of result.scores.slice(result.runs.length)) console.log(`  ${s.method}: ${s.lines.join(", ")}`);

  // The list of known bugs is the ones that were planted. A finding counted
  // against precision may still be a real problem nobody planted: read these.
  const extra = result.scores.flatMap((s) => s.falsePositives.map((f) => `${s.method}: line ${f.line}: ${f.title}`));
  if (extra.length) console.log(`\nFindings that match no planted bug (judge these by hand):\n  ${extra.join("\n  ")}`);
  if (savePath) {
    const saved = { fixture, date: new Date().toISOString().slice(0, 10), runs: result.runs, aggregated: result.aggregated };
    writeFileSync(savePath, JSON.stringify(saved, null, 2) + "\n");
    console.log(`\nSaved the findings to ${savePath}`);
  }
  console.log(`\nTokens: ${usage.input} in, ${usage.output} out, over ${calls} calls.`);
});
