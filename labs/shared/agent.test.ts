// @vitest-environment node
import { describe, it, expect } from "vitest";
import { runAgent, scripted, unansweredCalls, type Message, type Tool } from "./agent";

const echo: Tool = {
  name: "echo",
  description: "Return the text it was given.",
  inputSchema: { type: "object", properties: { text: { type: "string" } }, required: ["text"] },
  run: (input) => `echo: ${String(input.text)}`,
};

describe("runAgent", () => {
  it("returns the model's text when it asks for no tool", async () => {
    const history: Message[] = [{ role: "user", content: "hi" }];

    const result = await runAgent({ model: scripted([{ text: "hello" }]), tools: [], history });

    expect(result).toEqual({ status: "done", reply: "hello" });
    expect(history).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" },
    ]);
  });

  it("feeds each tool result back to the model", async () => {
    const history: Message[] = [{ role: "user", content: "hi" }];
    const model = scripted([
      { toolCalls: [{ id: "c1", name: "echo", input: { text: "a" } }] },
      { text: "done" },
    ]);

    await runAgent({ model, tools: [echo], history });

    expect(history[2]).toEqual({ role: "tool", toolCallId: "c1", name: "echo", content: "echo: a" });
    expect(history[3]).toEqual({ role: "assistant", content: "done" });
  });

  it("answers an unknown tool with an error the model can read", async () => {
    const history: Message[] = [{ role: "user", content: "hi" }];
    const model = scripted([{ toolCalls: [{ id: "c1", name: "nope", input: {} }] }, { text: "ok" }]);

    await runAgent({ model, tools: [echo], history });

    expect(history[2]).toEqual({
      role: "tool",
      toolCallId: "c1",
      name: "nope",
      content: "Unknown tool: nope",
      isError: true,
    });
  });

  it("turns a thrown tool error into an error result instead of crashing", async () => {
    const boom: Tool = { ...echo, name: "boom", run: () => { throw new Error("disk full"); } };
    const history: Message[] = [{ role: "user", content: "hi" }];
    const model = scripted([{ toolCalls: [{ id: "c1", name: "boom", input: {} }] }, { text: "ok" }]);

    await runAgent({ model, tools: [boom], history });

    expect(history[2]).toMatchObject({ content: "disk full", isError: true });
  });

  it("lets a hook hold a call: the tool does not run and the model sees the hook's text", async () => {
    let ran = 0;
    const counted: Tool = { ...echo, run: () => { ran++; return "ran"; } };
    const history: Message[] = [{ role: "user", content: "hi" }];
    const model = scripted([{ toolCalls: [{ id: "c1", name: "echo", input: {} }] }, { text: "ok" }]);

    await runAgent({ model, tools: [counted], history, hooks: { beforeTool: () => ({ hold: "not yet" }) } });

    expect(ran).toBe(0);
    expect(history[2]).toMatchObject({ toolCallId: "c1", content: "not yet" });
  });

  it("stops with the call unanswered when a hook pauses, and picks up after the answer is added", async () => {
    let ran = 0;
    const counted: Tool = { ...echo, run: () => { ran++; return "ran"; } };
    const history: Message[] = [{ role: "user", content: "hi" }];
    const model = scripted([
      { toolCalls: [
        { id: "c1", name: "slow", input: {} },
        { id: "c2", name: "echo", input: {} },
      ] },
      { text: "finished" },
    ]);
    const hooks = { beforeTool: (call: { name: string }) => (call.name === "slow" ? { pause: true as const } : undefined) };

    const first = await runAgent({ model, tools: [counted], history, hooks });

    expect(first).toEqual({ status: "paused", reply: "", pending: { id: "c1", name: "slow", input: {} } });
    expect(unansweredCalls(history).map((c) => c.id)).toEqual(["c1", "c2"]);

    history.push({ role: "tool", toolCallId: "c1", name: "slow", content: "42" });
    const second = await runAgent({ model, tools: [counted], history, hooks });

    expect(second).toEqual({ status: "done", reply: "finished" });
    expect(ran).toBe(1);
  });

  it("gives up after maxSteps instead of looping forever", async () => {
    const history: Message[] = [{ role: "user", content: "hi" }];
    const model = () => ({ toolCalls: [{ id: `c${history.length}`, name: "echo", input: { text: "x" } }] });

    await expect(runAgent({ model, tools: [echo], history, maxSteps: 3 })).rejects.toThrow(
      "Agent did not finish within 3 steps",
    );
  });
});

describe("scripted", () => {
  it("picks its turn from how many times the assistant has spoken, so a restarted process continues the script", () => {
    const model = scripted([{ text: "one" }, { text: "two" }]);

    const turn = model([
      { role: "user", content: "hi" },
      { role: "assistant", content: "one" },
      { role: "user", content: "again" },
    ]);

    expect(turn).toEqual({ text: "two" });
  });

  it("fails loudly when the script runs out", () => {
    const model = scripted([{ text: "one" }]);

    expect(() => model([{ role: "assistant", content: "one" }])).toThrow("Script has 1 turn(s); turn 2 was requested");
  });
});
