/**
 * The only thing the swarm's roles share: an append-only JSONL file.
 *
 * There is no update and no delete. Each entry carries the hash of the one
 * before it, so an edit or a removal anywhere breaks the chain and `verify`
 * says where. The chain makes tampering evident; it does not prevent it.
 *
 * Single-process only: `append` reads the tail and then writes, so two
 * processes appending at once could both take the same sequence number.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";

export interface LogEntry {
  seq: number;
  from: string;
  type: string;
  data: Record<string, unknown>;
  prev: string;
  hash: string;
}

const GENESIS = "genesis";

function digest(prev: string, body: Pick<LogEntry, "seq" | "from" | "type" | "data">): string {
  const { seq, from, type, data } = body;
  return createHash("sha256").update(prev).update(JSON.stringify({ seq, from, type, data })).digest("hex");
}

export class SharedLog {
  constructor(private readonly file: string) {}

  /** Entries with a sequence number above `afterSeq`. */
  read(afterSeq = 0): LogEntry[] {
    if (!existsSync(this.file)) return [];
    return readFileSync(this.file, "utf8")
      .split("\n")
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line) as LogEntry)
      .filter((entry) => entry.seq > afterSeq);
  }

  append(from: string, type: string, data: Record<string, unknown>): LogEntry {
    const all = this.read();
    const prev = all.at(-1)?.hash ?? GENESIS;
    const body = { seq: all.length + 1, from, type, data };
    const entry: LogEntry = { ...body, prev, hash: digest(prev, body) };
    appendFileSync(this.file, JSON.stringify(entry) + "\n");
    return entry;
  }

  /** Walk the chain from the start; report the first entry that does not fit. */
  verify(): { ok: true } | { ok: false; seq: number; reason: string } {
    let prev = GENESIS;
    for (const [i, entry] of this.read().entries()) {
      if (entry.seq !== i + 1) {
        return { ok: false, seq: entry.seq, reason: `entry ${entry.seq} is out of sequence` };
      }
      if (entry.prev !== prev) {
        return { ok: false, seq: entry.seq, reason: `entry ${entry.seq} does not follow entry ${i}` };
      }
      if (digest(prev, entry) !== entry.hash) {
        return { ok: false, seq: entry.seq, reason: `entry ${entry.seq} does not match its hash` };
      }
      prev = entry.hash;
    }
    return { ok: true };
  }
}
