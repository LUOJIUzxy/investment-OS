/**
 * Segment the conversations stored in the app's SQLite database, with both
 * units, and print how each one cuts. Reads only; nothing leaves the machine.
 *
 *   npx tsx labs/topic-segments/fromDb.ts prisma/dev.db [--show]
 *
 * There are no hand-marked topic changes in real conversations, so this
 * cannot say which cuts are right. It prints counts, and with --show the
 * start of each turn a segment begins at, for a person to judge.
 */
import path from "node:path";
import { segmentBySimilarity, userTurnSimilarities, type Embed, type Segment, type Turn, type Unit } from "./segment";
import type { StoredConversation } from "./search";

const { DatabaseSync } = process.getBuiltinModule("node:sqlite");

/** Conversations from the app's database, oldest message first. Opens it read-only. */
export function loadConversations(dbPath: string): StoredConversation[] {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const conversations = db.prepare("SELECT id, title FROM Conversation ORDER BY updatedAt, id").all() as {
      id: string;
      title: string | null;
    }[];
    const messages = db.prepare(
      "SELECT id, role, content FROM ConversationMessage WHERE conversationId = ? AND role IN ('USER', 'ASSISTANT') ORDER BY createdAt, id",
    );
    return conversations.map((c) => ({
      id: c.id,
      title: c.title ?? "",
      turns: (messages.all(c.id) as { id: string; role: string; content: string }[]).map((m) => ({
        id: m.id,
        role: m.role === "USER" ? ("user" as const) : ("assistant" as const),
        content: m.content,
      })),
    }));
  } finally {
    db.close();
  }
}

export interface CutSummary {
  conversations: number;
  /** Conversations with at least two user turns, the only ones that can be cut. */
  withGaps: number;
  userTurns: number;
  gaps: number;
  cuts: number;
  /** User turns in each segment, shortest first. */
  userTurnsPerSegment: number[];
}

export function cutSummary(segmented: { turns: Turn[]; segments: Segment[] }[]): CutSummary {
  const users = (turns: Turn[]) => turns.filter((t) => t.role === "user").length;
  const counts = segmented.map((c) => users(c.turns));
  return {
    conversations: segmented.length,
    withGaps: counts.filter((n) => n >= 2).length,
    userTurns: counts.reduce((a, b) => a + b, 0),
    gaps: counts.reduce((a, n) => a + Math.max(0, n - 1), 0),
    cuts: segmented.reduce((a, c) => a + Math.max(0, c.segments.length - 1), 0),
    userTurnsPerSegment: segmented.flatMap((c) => c.segments.map((s) => users(s.turns))).sort((a, b) => a - b),
  };
}

async function main(dbPath: string, show: boolean) {
  const conversations = loadConversations(dbPath);
  const cuttable = conversations.filter((c) => c.turns.filter((t) => t.role === "user").length >= 2);
  console.log(`${conversations.length} conversation(s) in ${dbPath}; ${cuttable.length} with two or more user turns.`);
  if (cuttable.length === 0) {
    console.log("Nothing to segment: a cut needs two user turns to compare.");
    return;
  }

  const { pipeline } = await import("@huggingface/transformers");
  const pipe = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  const embed: Embed = async (texts) => {
    const vectors: number[][] = [];
    for (const text of texts) {
      const output = await pipe(text, { pooling: "mean", normalize: true });
      vectors.push(Array.from(output.data as Float32Array));
    }
    return vectors;
  };

  for (const unit of ["user", "exchange"] as Unit[]) {
    const segmented = [];
    for (const c of conversations) {
      const sims = await userTurnSimilarities(c.turns, embed, unit);
      segmented.push({ ...c, segments: segmentBySimilarity(c.turns, sims) });
    }
    const s = cutSummary(segmented);
    const median = s.userTurnsPerSegment[Math.floor(s.userTurnsPerSegment.length / 2)];
    console.log(
      `\n${unit}: ${s.cuts} cut(s) at ${s.gaps} gap(s) between ${s.userTurns} user turns; ` +
        `${s.userTurnsPerSegment.length} segment(s), median ${median} user turn(s), longest ${s.userTurnsPerSegment.at(-1)}.`,
    );
    if (!show) continue;
    for (const c of segmented) {
      if (c.segments.length < 2) continue;
      console.log(`  ${c.title || c.id}`);
      for (const segment of c.segments.slice(1)) {
        console.log(`    cut before: ${segment.turns[0].content.replace(/\s+/g, " ").slice(0, 70)}`);
      }
    }
  }
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith("fromDb")) {
  const [dbPath, ...flags] = process.argv.slice(2);
  if (!dbPath) {
    console.error("usage: fromDb.ts <path-to-sqlite-db> [--show]");
    process.exit(2);
  }
  void main(dbPath, flags.includes("--show"));
}
