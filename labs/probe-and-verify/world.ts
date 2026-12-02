/**
 * labs/probe-and-verify/world.ts — a handful of files in memory, the tools
 * that edit them, and a wrapper that reports what a tool call changed.
 */
import type { Tool } from "../shared/agent";

export interface FileEntry {
  content: string;
  readOnly?: boolean;
}

export interface World {
  files: Map<string, FileEntry>;
  /** What each file held before its last change, for `restore_file`. */
  previous: Map<string, string>;
}

export function makeWorld(files: Record<string, string | FileEntry>): World {
  const entries = Object.entries(files).map(
    ([name, f]) => [name, typeof f === "string" ? { content: f } : { ...f }] as const,
  );
  return { files: new Map(entries), previous: new Map() };
}

export function contents(world: World): Record<string, string> {
  return Object.fromEntries([...world.files].map(([name, f]) => [name, f.content]));
}

function writable(world: World, file: string): FileEntry {
  const entry = world.files.get(file);
  if (!entry) throw new Error(`No such file: ${file}`);
  if (entry.readOnly) throw new Error(`${file} is read-only`);
  return entry;
}

/**
 * `replace_text` behaves like a careless search-and-replace: it replaces every
 * occurrence and answers "ok" whether it replaced three or none.
 */
export function fileTools(world: World): Tool[] {
  return [
    {
      name: "read_file",
      description: "Return a file's text",
      inputSchema: { type: "object", properties: { file: { type: "string" } }, required: ["file"] },
      run: (input) => {
        const entry = world.files.get(String(input.file));
        if (!entry) throw new Error(`No such file: ${String(input.file)}`);
        return entry.content;
      },
    },
    {
      name: "replace_text",
      description: "Replace every occurrence of `find` in a file",
      inputSchema: {
        type: "object",
        properties: { file: { type: "string" }, find: { type: "string" }, replace: { type: "string" } },
        required: ["file", "find", "replace"],
      },
      run: (input) => {
        const file = String(input.file);
        const entry = writable(world, file);
        world.previous.set(file, entry.content);
        entry.content = entry.content.split(String(input.find)).join(String(input.replace));
        return "ok";
      },
    },
    {
      name: "restore_file",
      description: "Put a file back to what it held before its last change",
      inputSchema: { type: "object", properties: { file: { type: "string" } }, required: ["file"] },
      run: (input) => {
        const file = String(input.file);
        const entry = writable(world, file);
        const before = world.previous.get(file);
        if (before !== undefined) entry.content = before;
        return "ok";
      },
    },
  ];
}

export interface ChangedLine {
  file: string;
  line: number;
  before: string;
  after: string;
}

/**
 * Wrap a tool so its result says what changed. The list comes from comparing
 * the files before and after the call, not from anything the tool claims.
 */
export function withChangeReport(tool: Tool, world: World): Tool {
  return {
    ...tool,
    run: async (input) => {
      const before = contents(world);
      const result = await tool.run(input);
      const after = contents(world);
      const changed: ChangedLine[] = [];
      for (const file of new Set([...Object.keys(before), ...Object.keys(after)])) {
        const was = (before[file] ?? "").split("\n");
        const is = (after[file] ?? "").split("\n");
        for (let i = 0; i < Math.max(was.length, is.length); i++) {
          if (was[i] !== is[i]) {
            changed.push({ file, line: i + 1, before: was[i] ?? "", after: is[i] ?? "" });
          }
        }
      }
      return JSON.stringify({ result, changed });
    },
  };
}
