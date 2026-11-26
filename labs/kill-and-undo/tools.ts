/** Two tools, each paired with its undo: write → put back what was there, create → archive. */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { UndoableTool } from "./journal";

export interface Rec {
  id: string;
  archived: boolean;
}

export function readRecords(store: string): Rec[] {
  return existsSync(store) ? (JSON.parse(readFileSync(store, "utf8")) as Rec[]) : [];
}

function writeRecords(store: string, records: Rec[]): void {
  writeFileSync(store, JSON.stringify(records));
}

export const fileTools: Record<string, UndoableTool> = {
  write_file: {
    snapshot: (args) => {
      const file = String(args.path);
      return existsSync(file) ? readFileSync(file, "utf8") : null;
    },
    do: async (args) => writeFileSync(String(args.path), String(args.content)),
    // Deleting would be wrong when the write replaced an existing file.
    undo: async (args, before) => {
      if (typeof before === "string") writeFileSync(String(args.path), before);
      else rmSync(String(args.path), { force: true });
    },
  },

  create_record: {
    snapshot: (args) => readRecords(String(args.store)).find((r) => r.id === args.id) ?? null,
    do: async (args) => {
      const store = String(args.store);
      const records = readRecords(store);
      const existing = records.find((r) => r.id === args.id);
      if (existing && !existing.archived) throw new Error(`Record ${String(args.id)} already exists`);
      if (existing) existing.archived = false;
      else records.push({ id: String(args.id), archived: false });
      writeRecords(store, records);
    },
    // Archive rather than delete: something may already point at the record.
    // If the record was there before this step, put it back as it was.
    undo: async (args, before) => {
      const store = String(args.store);
      const records = readRecords(store);
      const record = records.find((r) => r.id === args.id);
      if (!record) return;
      record.archived = before ? (before as Rec).archived : true;
      writeRecords(store, records);
    },
  },
};
