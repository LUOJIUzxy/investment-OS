// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runAgent, scripted, type Message, type Tool } from "../shared/agent";
import { loadRules, ruleHook } from "./ruleHook";

const rules = loadRules(path.resolve("labs/pre-tool-hook/rules.json"));
const PROD_RULE =
  'Not run yet. Stored rule "prod-writes" applies to this call:\n' +
  "Files under prod/ are live for users as soon as they are written. Write to staging/ first unless the user asked for prod by name in this conversation.\n" +
  "If the call still fits, send it again unchanged. Otherwise change it or drop it.";

let files: Record<string, string>;
let writeFile: Tool;
beforeEach(() => {
  files = {};
  writeFile = {
    name: "write_file",
    description: "Write a file.",
    inputSchema: { type: "object" },
    run: (input) => {
      files[String(input.path)] = String(input.content);
      return `Wrote ${String(input.path)}`;
    },
  };
});

const write = (id: string, file: string, content = "v2") => ({
  toolCalls: [{ id, name: "write_file", input: { path: file, content } }],
});
const run = (turns: Parameters<typeof scripted>[0]) => {
  const history: Message[] = [{ role: "user", content: "Ship the new banner." }];
  return runAgent({ model: scripted(turns), tools: [writeFile], history, hooks: { beforeTool: ruleHook(rules) } }).then(
    () => history,
  );
};

describe("pre-tool hook with stored rules", () => {
  it("lets a call no rule matches run straight away", async () => {
    const history = await run([write("c1", "staging/banner.html"), { text: "done" }]);

    expect(files).toEqual({ "staging/banner.html": "v2" });
    expect(history[2]).toMatchObject({ content: "Wrote staging/banner.html" });
  });

  it("holds a matching call and puts the stored rule in front of the model instead", async () => {
    const history = await run([write("c1", "prod/banner.html"), { text: "I'll wait." }]);

    expect(files).toEqual({});
    expect(history[2]).toEqual({ role: "tool", toolCallId: "c1", name: "write_file", content: PROD_RULE });
  });

  it("runs the call when the model sends it again after reading the rule", async () => {
    const history = await run([write("c1", "prod/banner.html"), write("c2", "prod/banner.html"), { text: "done" }]);

    expect(files).toEqual({ "prod/banner.html": "v2" });
    expect(history.filter((m) => m.role === "tool").map((m) => m.content)).toEqual([
      PROD_RULE,
      "Wrote prod/banner.html",
    ]);
  });

  it("leaves prod untouched when the model changes course after reading the rule", async () => {
    await run([write("c1", "prod/banner.html"), write("c2", "staging/banner.html"), { text: "Staged it." }]);

    expect(files).toEqual({ "staging/banner.html": "v2" });
  });

  it("shows a rule once per run, not on every matching call", async () => {
    const history = await run([
      write("c1", "prod/a.html"),
      write("c2", "prod/a.html"),
      write("c3", "prod/b.html"),
      { text: "done" },
    ]);

    expect(Object.keys(files)).toEqual(["prod/a.html", "prod/b.html"]);
    expect(history.filter((m) => m.role === "tool" && m.content.startsWith("Not run yet"))).toHaveLength(1);
  });

  it("shows every rule that matches, in one hold", async () => {
    const history = await run([write("c1", "prod/config.js", "API_KEY = 'abc'"), { text: "ok" }]);

    const held = history[2].content;
    expect(held).toContain('Stored rule "prod-writes"');
    expect(held).toContain('Stored rule "no-keys-in-files"');
    expect(files).toEqual({});
  });
});

describe("loadRules", () => {
  const file = (content: unknown) => {
    const p = path.join(mkdtempSync(path.join(tmpdir(), "rules-")), "rules.json");
    writeFileSync(p, JSON.stringify(content));
    return p;
  };

  it("rejects a rule whose pattern is not a valid regular expression", () => {
    expect(() => loadRules(file([{ id: "r", tool: "t", arg: "a", pattern: "(", text: "x" }]))).toThrow(
      'Rule "r" has an invalid pattern',
    );
  });

  it("rejects a rule with a missing field", () => {
    expect(() => loadRules(file([{ id: "r", tool: "t", pattern: "x", text: "x" }]))).toThrow(/arg/);
  });
});
