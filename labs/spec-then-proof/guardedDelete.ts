/**
 * Specs separate from proofs, applied to one risky tool.
 *
 * In AlphaProof's published IMO solutions the statement of each theorem was
 * written and checked by people, the proof was found by the machine, and the
 * Lean kernel checked that the proof fits the statement. A reader has to trust
 * only the short statement, never the long proof.
 *
 * Here the same split guards `delete_notes`:
 *  - the SPEC is a tiny, closed description of what the call may do. The
 *    sentence the human approves is generated from it by this code, never
 *    written by the model;
 *  - the ACTION is the concrete list of ids;
 *  - the CHECK is a dry run on a copy, comparing before and after against the
 *    spec. It runs before anyone is asked, and again just before the real
 *    delete.
 *
 * The human approves a spec once; any action that passes the check under that
 * spec may run. The human never reviews ids.
 */
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Tool } from "../shared/agent";

export interface Note {
  id: string;
  title: string;
  archived: boolean;
}

/** `.strict()` matters: there is no field for the model to describe the spec in its own words. */
const SpecSchema = z
  .object({
    maxDeleted: z.number().int().positive(),
    only: z.enum(["archived", "any"]),
  })
  .strict();

export type DeleteSpec = z.infer<typeof SpecSchema>;

export function describeSpec(spec: DeleteSpec): string {
  const count = `${spec.maxDeleted} ${spec.maxDeleted === 1 ? "note" : "notes"}`;
  const which = spec.only === "archived" ? "and only archived ones" : "archived or not";
  return `Delete at most ${count}, ${which}. Nothing else changes.`;
}

export function specHash(spec: DeleteSpec): string {
  return createHash("sha256")
    .update(JSON.stringify({ maxDeleted: spec.maxDeleted, only: spec.only }))
    .digest("hex");
}

/** The one function that deletes. The dry run and the real run both go through it. */
function applyDelete(notes: Note[], ids: string[]): Note[] {
  return notes.filter((note) => !ids.includes(note.id));
}

/** Dry-run the action on a copy and list every way the outcome breaks the spec. Empty means it fits. */
export function checkAction(spec: DeleteSpec, ids: string[], notes: Note[]): string[] {
  const violations = ids
    .filter((id) => !notes.some((note) => note.id === id))
    .map((id) => `Note ${id} does not exist.`);

  const after = applyDelete(structuredClone(notes), ids);
  const removed = notes.filter((note) => !after.some((a) => a.id === note.id));
  const changed = after.filter(
    (a) => JSON.stringify(a) !== JSON.stringify(notes.find((note) => note.id === a.id)),
  );

  if (removed.length > spec.maxDeleted) {
    violations.push(`It would delete ${removed.length} notes; the spec allows at most ${spec.maxDeleted}.`);
  }
  if (spec.only === "archived") {
    for (const note of removed.filter((n) => !n.archived)) {
      violations.push(`It would delete "${note.title}" (${note.id}), which is not archived.`);
    }
  }
  if (changed.length > 0) {
    violations.push(`It would change ${changed.length} note(s) it does not delete.`);
  }
  return violations;
}

const bullets = (lines: string[]) => lines.map((line) => `- ${line}`).join("\n");

export interface Gate {
  /** Put the generated sentence in front of a person; resolve true to approve the spec. */
  ask(question: { summary: string; hash: string }): Promise<boolean>;
  /** Hashes of specs already approved. */
  approvals: Set<string>;
}

export function guardedDelete(store: { notes: Note[] }, gate: Gate): Tool {
  return {
    name: "delete_notes",
    description:
      "Permanently delete notes. Give a spec (the most this call may do) and the ids to delete. " +
      "A person approves the spec; the ids are checked against it automatically.",
    inputSchema: {
      type: "object",
      properties: {
        spec: {
          type: "object",
          properties: {
            maxDeleted: { type: "integer", minimum: 1 },
            only: { type: "string", enum: ["archived", "any"] },
          },
          required: ["maxDeleted", "only"],
          additionalProperties: false,
        },
        ids: { type: "array", items: { type: "string" }, minItems: 1 },
      },
      required: ["spec", "ids"],
      additionalProperties: false,
    },
    async run(input) {
      const parsedSpec = SpecSchema.safeParse(input.spec);
      if (!parsedSpec.success) {
        throw new Error(`Invalid spec: ${parsedSpec.error.issues.map((i) => i.message).join("; ")}`);
      }
      const parsedIds = z.array(z.string()).min(1).safeParse(input.ids);
      if (!parsedIds.success) throw new Error("`ids` must be a non-empty list of note ids.");
      const spec = parsedSpec.data;
      const ids = parsedIds.data;

      const before = checkAction(spec, ids, store.notes);
      if (before.length > 0) {
        throw new Error(`The action does not meet its spec, so nobody was asked:\n${bullets(before)}`);
      }

      const hash = specHash(spec);
      const summary = describeSpec(spec);
      if (!gate.approvals.has(hash)) {
        if (!(await gate.ask({ summary, hash }))) throw new Error(`Not approved: ${summary}`);
        gate.approvals.add(hash);
      }

      // The wait for a person can be long. Check against the notes as they are now.
      const now = checkAction(spec, ids, store.notes);
      if (now.length > 0) {
        throw new Error(`Approved, but the notes changed since the check:\n${bullets(now)}`);
      }
      store.notes = applyDelete(store.notes, ids);
      return `Deleted ${ids.length} ${ids.length === 1 ? "note" : "notes"}: ${ids.join(", ")}.`;
    },
  };
}
