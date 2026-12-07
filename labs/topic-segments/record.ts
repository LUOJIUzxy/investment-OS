/**
 * Embed the fixture conversations with the real model, once per unit (user
 * turns alone, and user turns with the replies around them), and save how
 * similar each turn is to the next. The tests then segment with real numbers
 * without loading a model.
 *
 *   npx tsx labs/topic-segments/record.ts
 *
 * Uses all-MiniLM-L6-v2 through @huggingface/transformers, the same model and
 * settings as the app (lib/ai/embeddings/transformers.ts) and the model the
 * E2Mem paper uses. The weights are read from the package's cache; the first
 * run on a machine without them downloads them.
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { userTurnSimilarities, type Embed, type Unit } from "./segment";
import { CONVERSATIONS } from "./fixtures/conversations";

const MODEL = "Xenova/all-MiniLM-L6-v2";

async function main() {
  const { pipeline } = await import("@huggingface/transformers");
  const pipe = await pipeline("feature-extraction", MODEL);
  const embed: Embed = async (texts) => {
    const vectors: number[][] = [];
    for (const text of texts) {
      const output = await pipe(text, { pooling: "mean", normalize: true });
      vectors.push(Array.from(output.data as Float32Array));
    }
    return vectors;
  };

  const similarities: Record<Unit, Record<string, number[]>> = { user: {}, exchange: {} };
  for (const unit of ["user", "exchange"] as const) {
    for (const conversation of CONVERSATIONS) {
      const sims = await userTurnSimilarities(conversation.turns, embed, unit);
      similarities[unit][conversation.id] = sims.map((s) => Math.round(s * 10_000) / 10_000);
      console.log(unit.padEnd(8), conversation.id, similarities[unit][conversation.id].join("  "));
    }
  }
  const file = path.join(path.dirname(path.resolve(process.argv[1])), "fixtures", "similarities.json");
  writeFileSync(file, JSON.stringify({ model: MODEL, similarities }, null, 2) + "\n");
}

void main();
