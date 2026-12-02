/**
 * labs/probe-and-verify/tasks.ts — ten small editing tasks and the stand-in
 * model that attempts them.
 *
 * The stand-in follows one fixed policy in every arm. It differs between arms
 * only in what it is told: when a tool result lists what changed it acts on
 * the list, and when the result is a bare "ok" it has nothing to act on.
 */
import type { Model, ModelTurn } from "../shared/agent";
import type { FileEntry } from "./world";

export interface Edit {
  file: string;
  /** A word that identifies the line to change. */
  key: string;
  from: string;
  to: string;
  /** The text the model first believes is in the file. */
  guess: string;
}

export interface Task {
  id: string;
  goal: string;
  /** Files the task needs to exist and be writable. */
  files: string[];
  world: Record<string, string | FileEntry>;
  edits: Edit[];
}

const timeout = (file: string, guess = "timeout=30"): Edit => ({
  file,
  key: "timeout",
  from: "30",
  to: "60",
  guess,
});

export const TASKS: Task[] = [
  {
    id: "exact-one-file",
    goal: "Raise the timeout to 60 in app.conf.",
    files: ["app.conf"],
    world: { "app.conf": "timeout=30\nname=api\n" },
    edits: [timeout("app.conf")],
  },
  {
    id: "exact-two-files",
    goal: "Raise the timeout to 60 in a.conf and b.conf.",
    files: ["a.conf", "b.conf"],
    world: { "a.conf": "timeout=30\n", "b.conf": "timeout=30\n" },
    edits: [timeout("a.conf"), timeout("b.conf")],
  },
  {
    id: "spacing-differs",
    goal: "Raise the timeout to 60 in app.conf.",
    files: ["app.conf"],
    world: { "app.conf": "timeout=30\nname=api\n" },
    edits: [timeout("app.conf", "timeout = 30")],
  },
  {
    id: "case-differs",
    goal: "Raise the timeout to 60 in app.conf.",
    files: ["app.conf"],
    world: { "app.conf": "Timeout=30\nname=api\n" },
    edits: [timeout("app.conf")],
  },
  {
    id: "too-broad",
    goal: "Raise the timeout to 60 in app.conf.",
    files: ["app.conf"],
    world: { "app.conf": "timeout=30\nretries=30\nport=3030\n" },
    edits: [timeout("app.conf", "30")],
  },
  {
    id: "second-file-read-only",
    goal: "Raise the timeout to 60 in a.conf and b.conf.",
    files: ["a.conf", "b.conf"],
    world: { "a.conf": "timeout=30\n", "b.conf": { content: "timeout=30\n", readOnly: true } },
    edits: [timeout("a.conf"), timeout("b.conf")],
  },
  {
    id: "second-file-missing",
    goal: "Raise the timeout to 60 in a.conf and b.conf.",
    files: ["a.conf", "b.conf"],
    world: { "a.conf": "timeout=30\n" },
    edits: [timeout("a.conf"), timeout("b.conf")],
  },
  {
    id: "only-file-missing",
    goal: "Raise the timeout to 60 in app.conf.",
    files: ["app.conf"],
    world: {},
    edits: [timeout("app.conf")],
  },
  {
    id: "too-broad-in-second",
    goal: "Raise the timeout to 60 in a.conf, b.conf and c.conf.",
    files: ["a.conf", "b.conf", "c.conf"],
    world: {
      "a.conf": "timeout=30\n",
      "b.conf": "timeout=30\nretries=30\n",
      "c.conf": "timeout=30\n",
    },
    edits: [timeout("a.conf"), timeout("b.conf", "30"), timeout("c.conf")],
  },
  {
    id: "no-match-in-second",
    goal: "Raise the timeout to 60 in a.conf and b.conf.",
    files: ["a.conf", "b.conf"],
    world: { "a.conf": "timeout=30\n", "b.conf": "timeout: 30\n" },
    edits: [timeout("a.conf"), timeout("b.conf")],
  },
];

/** The line an edit is aimed at: the first one that mentions its key. */
export function targetLine(text: string, edit: Edit): string | undefined {
  return text.split("\n").find((l) => l.toLowerCase().includes(edit.key.toLowerCase()));
}

/** How many lines a tool result says changed, or undefined when it does not say. */
function changedCount(content: string): number | undefined {
  try {
    const parsed = JSON.parse(content) as { changed?: unknown };
    return Array.isArray(parsed.changed) ? parsed.changed.length : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The stand-in model. It keeps no state: the id of its last call (`e<edit>-<phase>`)
 * and that call's result say where it is.
 */
export function standIn(task: Task): Model {
  const call = (id: string, name: string, input: Record<string, unknown>): ModelTurn => ({
    toolCalls: [{ id, name, input }],
  });
  const guess = (i: number): ModelTurn => {
    const e = task.edits[i];
    return call(`e${i}-guess`, "replace_text", {
      file: e.file,
      find: e.guess,
      replace: e.guess.replace(e.from, e.to),
    });
  };

  return (history) => {
    const last = [...history].reverse().find((m) => m.role === "assistant");
    if (!last || last.role !== "assistant" || !last.toolCalls?.length) return guess(0);

    const made = last.toolCalls[0];
    const result = history.find((m) => m.role === "tool" && m.toolCallId === made.id);
    if (!result || result.role !== "tool") throw new Error(`No result for ${made.id}`);
    const [, index, phase] = /^e(\d+)-(\w+)$/.exec(made.id)!;
    const i = Number(index);
    const edit = task.edits[i];

    if (result.isError) return { text: `Could not finish: ${result.content}` };
    const next = (): ModelTurn => (i + 1 < task.edits.length ? guess(i + 1) : { text: "Done." });
    const read = () => call(`e${i}-read`, "read_file", { file: edit.file });

    if (phase === "guess" || phase === "exact") {
      const changed = changedCount(result.content);
      if (changed === undefined || changed === 1) return next();
      if (phase === "exact") {
        return { text: `Could not finish: ${edit.file} did not change as intended` };
      }
      return changed === 0
        ? read()
        : call(`e${i}-restore`, "restore_file", { file: edit.file });
    }
    if (phase === "restore") return read();

    // phase === "read": use the line as it really is.
    const line = targetLine(result.content, edit);
    if (!line) return { text: `Could not finish: no ${edit.key} line in ${edit.file}` };
    return call(`e${i}-exact`, "replace_text", {
      file: edit.file,
      find: line,
      replace: line.replace(edit.from, edit.to),
    });
  };
}
