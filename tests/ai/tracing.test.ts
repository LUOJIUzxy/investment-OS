// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import {
  flushTraces,
  resetTracing,
  traceAnthropic,
  traced,
  traceOpenAI,
  tracingEnabled,
} from "@/lib/ai/tracing";
import { anthropicText, openaiText, startFakeServers, withEnv, type FakeServers } from "./helpers/fakeServers";

let servers: FakeServers;
let restoreEnv: () => void = () => {};
beforeEach(async () => {
  servers = await startFakeServers();
  resetTracing();
});
afterEach(async () => {
  await flushTraces();
  restoreEnv();
  resetTracing();
  await servers.close();
});

const on = () =>
  (restoreEnv = withEnv({
    LANGSMITH_TRACING: "true",
    LANGSMITH_API_KEY: "test-key",
    LANGSMITH_ENDPOINT: servers.url,
  }));

describe("tracingEnabled", () => {
  it.each([
    [{}, false],
    [{ LANGSMITH_TRACING: "true" }, false],
    [{ LANGSMITH_API_KEY: "test-key" }, false],
    [{ LANGSMITH_TRACING: "false", LANGSMITH_API_KEY: "test-key" }, false],
    [{ LANGSMITH_TRACING: "true", LANGSMITH_API_KEY: "test-key" }, true],
  ])("with %o is %s", (env, expected) => {
    restoreEnv = withEnv(env);

    expect(tracingEnabled()).toBe(expected);
  });
});

describe("with tracing off", () => {
  it("hands back the very same clients and function, so there is nothing that could send", async () => {
    restoreEnv = withEnv({ LANGSMITH_ENDPOINT: servers.url });
    const anthropic = new Anthropic({ apiKey: "test-key" });
    const openai = new OpenAI({ apiKey: "test-key" });
    const fn = async (q: string) => q;

    expect(traceAnthropic(anthropic)).toBe(anthropic);
    expect(traceOpenAI(openai)).toBe(openai);
    expect(traced("answer", "chain", fn)).toBe(fn);
    await flushTraces();
    expect(servers.runs()).toEqual([]);
  });
});

describe("with tracing on", () => {
  it("sends a chain run with its tool run nested under it", async () => {
    on();
    const lookup = traced("lookup", "tool", async (q: string) => `found ${q}`);
    const answer = traced("answer", "chain", async (q: string) => lookup(q), {
      metadata: { thread_id: "c1" },
    });

    const result = await answer("nvda");
    await flushTraces();

    expect(result).toBe("found nvda");
    const runs = servers.runs();
    const chain = runs.find((r) => r.name === "answer")!;
    const tool = runs.find((r) => r.name === "lookup")!;
    expect(runs).toHaveLength(2);
    expect([chain.run_type, tool.run_type]).toEqual(["chain", "tool"]);
    expect(tool.parent_run_id).toBe(chain.id);
    expect(chain.extra?.metadata?.thread_id).toBe("c1");
    expect(JSON.stringify(tool.outputs)).toContain("found nvda");
  });

  it("records what a traced function was given through processInputs, not its raw arguments", async () => {
    on();
    const reply = traced("reply", "chain", async (secret: string) => secret.length, {
      processInputs: (secret) => ({ length: secret.length }),
    });

    await reply("a long private message");
    await flushTraces();

    expect(servers.runs()[0].inputs).toEqual({ length: 22 });
    expect(JSON.stringify(servers.runs())).not.toContain("a long private message");
  });

  it("traces a call made with this project's Anthropic SDK version", async () => {
    on();
    servers.modelReplies.push(anthropicText("hello"));
    const client = traceAnthropic(new Anthropic({ apiKey: "test-key", baseURL: servers.url }));

    const message = await client.messages.create({
      model: "claude-opus-4-8",
      max_tokens: 16,
      messages: [{ role: "user", content: "say hello" }],
    });
    await flushTraces();

    expect(message.content).toEqual([{ type: "text", text: "hello" }]);
    const [run] = servers.runs();
    expect(run.run_type).toBe("llm");
    expect(run.extra?.metadata?.ls_model_name).toBe("claude-opus-4-8");
    expect(JSON.stringify(run.inputs)).toContain("say hello");
    expect(JSON.stringify(run.outputs)).toContain("hello");
  });

  it("traces a call made with this project's OpenAI SDK version", async () => {
    on();
    servers.modelReplies.push(openaiText("hi there"));
    const client = traceOpenAI(new OpenAI({ apiKey: "test-key", baseURL: servers.url }));

    const completion = await client.chat.completions.create({
      model: "gpt-4o",
      messages: [{ role: "user", content: "say hi" }],
    });
    await flushTraces();

    expect(completion.choices[0].message.content).toBe("hi there");
    const [run] = servers.runs();
    expect(run.run_type).toBe("llm");
    expect(run.extra?.metadata?.ls_model_name).toBe("gpt-4o");
    expect(JSON.stringify(run.outputs)).toContain("hi there");
  });
});
