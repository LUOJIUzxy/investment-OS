// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import { runAgent, type Message, type Model, type Tool } from "../shared/agent";
import { makeRunScript } from "./runScript";
import { noteTools, NOTES } from "./noteTools";

let calls: string[];
let tools: Tool[];
beforeEach(() => {
  calls = [];
  tools = noteTools((name) => calls.push(name));
});
const script = (code: string, options?: Parameters<typeof makeRunScript>[1]) =>
  makeRunScript(tools, options).run({ code });

describe("run_script", () => {
  it("runs model-written JavaScript that calls the existing tools and returns only what the script returns", async () => {
    const out = await script(`
      const ids = await tools.list_notes();
      const first = await tools.get_note({ id: ids[0] });
      return { count: ids.length, firstTitle: first.title };
    `);

    expect(out).toBe('Result: {"count":30,"firstTitle":"Note 1"}');
    expect(calls).toEqual(["list_notes", "get_note"]);
  });

  it("includes what the script logged", async () => {
    const out = await script(`console.log("checking", { n: 2 }); return 1;`);

    expect(out).toBe('checking {"n":2}\nResult: 1');
  });

  it("lets the script catch a tool error and carry on", async () => {
    const out = await script(`
      try { await tools.get_note({ id: "missing" }); } catch (e) { return "caught: " + e.message; }
    `);

    expect(out).toBe('Result: "caught: No note with id missing"');
  });

  it("reports an uncaught error as a failed call the model can read", async () => {
    await expect(script(`await tools.get_note({ id: "missing" });`)).rejects.toThrow(
      "Script failed: No note with id missing",
    );
    await expect(script(`return ids.length;`)).rejects.toThrow("Script failed: ids is not defined");
    await expect(script(`return (;`)).rejects.toThrow(/^Script failed: /);
  });

  it("stops a script that never finishes, even one that never yields", async () => {
    await expect(script(`while (true) {}`, { timeoutMs: 300 })).rejects.toThrow(
      "Script did not finish within 300 ms and was stopped.",
    );
    await expect(script(`await new Promise(() => {});`, { timeoutMs: 300 })).rejects.toThrow(
      "Script did not finish within 300 ms and was stopped.",
    );
  });

  it("cuts oversized output and says so", async () => {
    const out = await script(`return "x".repeat(500);`, { maxOutputChars: 100 });

    expect(out).toHaveLength(100 + "\n[cut: the script returned 510 characters; return less]".length);
    expect(out.endsWith("[cut: the script returned 510 characters; return less]")).toBe(true);
  });

  it("gives the script no require and no process", async () => {
    expect(await script(`return [typeof require, typeof process, typeof fetch];`)).toBe(
      'Result: ["undefined","undefined","undefined"]',
    );
  });
});

describe("one script versus many tool calls, on the same task", () => {
  // Task: how many words are there in the notes that mention NVDA?
  const expected = NOTES.filter((n) => n.body.includes("NVDA")).reduce((sum, n) => sum + n.body.split(" ").length, 0);
  const contextChars = (history: Message[]) =>
    history.filter((m) => m.role === "tool").reduce((sum, m) => sum + m.content.length, 0);

  const withToolCalls: Model = (history) => {
    const results = history.filter((m) => m.role === "tool");
    if (results.length === 0) return { toolCalls: [{ id: "list", name: "list_notes", input: {} }] };
    if (results.length === 1) {
      const ids = JSON.parse(results[0].content) as string[];
      return { toolCalls: ids.map((id) => ({ id: `get-${id}`, name: "get_note", input: { id } })) };
    }
    const notes = results.slice(1).map((m) => JSON.parse(m.content) as { body: string });
    const words = notes.filter((n) => n.body.includes("NVDA")).reduce((sum, n) => sum + n.body.split(" ").length, 0);
    return { text: String(words) };
  };

  const withScript: Model = (history) => {
    const result = history.find((m) => m.role === "tool");
    if (!result) {
      return {
        toolCalls: [{
          id: "s1",
          name: "run_script",
          input: {
            code: `
              const ids = await tools.list_notes();
              const notes = await Promise.all(ids.map((id) => tools.get_note({ id })));
              return notes.filter((n) => n.body.includes("NVDA")).reduce((sum, n) => sum + n.body.split(" ").length, 0);
            `,
          },
        }],
      };
    }
    return { text: result.content.replace("Result: ", "") };
  };

  it("gets the same answer with one model round-trip fewer and a fraction of the tool output in context", async () => {
    const a: Message[] = [{ role: "user", content: "How many words are in the notes that mention NVDA?" }];
    const b: Message[] = [{ role: "user", content: "How many words are in the notes that mention NVDA?" }];

    const direct = await runAgent({ model: withToolCalls, tools, history: a });
    const scripted = await runAgent({ model: withScript, tools: [makeRunScript(tools)], history: b });

    expect(direct.reply).toBe(String(expected));
    expect(scripted.reply).toBe(String(expected));
    expect(a.filter((m) => m.role === "assistant")).toHaveLength(3);
    expect(b.filter((m) => m.role === "assistant")).toHaveLength(2);
    expect(a.filter((m) => m.role === "tool")).toHaveLength(31);
    expect(b.filter((m) => m.role === "tool")).toHaveLength(1);
    expect(contextChars(b)).toBeLessThan(contextChars(a) / 100);
    // Both ways did the same work against the tools: 1 list and 30 gets each.
    expect(calls.filter((c) => c === "get_note")).toHaveLength(60);
  });
});
