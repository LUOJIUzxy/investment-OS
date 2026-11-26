// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { chatReply } from "@/lib/ai/chat";
import { getProvider } from "@/lib/ai";
import { flushTraces, resetTracing } from "@/lib/ai/tracing";
import {
  anthropicText,
  anthropicToolUse,
  startFakeServers,
  withEnv,
  type FakeServers,
} from "./helpers/fakeServers";

/**
 * End to end with the real Anthropic SDK: the model API and the LangSmith
 * ingest API are both the local fake server.
 */
let servers: FakeServers;
let restoreEnv: () => void = () => {};
beforeEach(async () => {
  servers = await startFakeServers();
  resetTracing();
  await prisma.conversationMessage.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.aiConfig.deleteMany();
  const earlier = await prisma.conversation.create({ data: { title: "Meme coins" } });
  await prisma.conversationMessage.create({
    data: { conversationId: earlier.id, role: "USER", content: "I bought DOGE because of FOMO" },
  });
  servers.modelReplies.push(
    anthropicToolUse("search_past_conversations", {
      pattern: "fomo",
      expectation: "The user mentioned FOMO before.",
    }),
    anthropicText("Yes: you bought DOGE out of FOMO."),
  );
});
afterEach(async () => {
  await flushTraces();
  restoreEnv();
  resetTracing();
  await servers.close();
});
afterAll(async () => {
  await prisma.$disconnect();
});

const ask = () =>
  chatReply([{ id: "m1", role: "USER", content: "Have I talked about FOMO before?" }], undefined, {
    conversationId: "c1",
  });

describe("coach reply tracing", () => {
  it("sends one trace per reply: the reply, each model call and each tool call", async () => {
    restoreEnv = withEnv({
      ANTHROPIC_API_KEY: "test-key",
      ANTHROPIC_BASE_URL: servers.url,
      LANGSMITH_TRACING: "true",
      LANGSMITH_API_KEY: "test-key",
      LANGSMITH_ENDPOINT: servers.url,
    });

    const reply = await ask();
    await flushTraces();

    expect(reply).toBe("Yes: you bought DOGE out of FOMO.");
    const runs = servers.runs();
    const root = runs.find((r) => r.name === "coach_reply")!;
    const children = runs.filter((r) => r.parent_run_id === root.id);
    expect(runs).toHaveLength(4);
    expect(root.run_type).toBe("chain");
    expect(children.map((r) => r.run_type).sort()).toEqual(["llm", "llm", "tool"]);
    expect(children.find((r) => r.run_type === "tool")?.name).toBe("search_past_conversations");
  });

  it("groups replies by conversation and keeps the reply's own record small", async () => {
    restoreEnv = withEnv({
      ANTHROPIC_API_KEY: "test-key",
      ANTHROPIC_BASE_URL: servers.url,
      LANGSMITH_TRACING: "true",
      LANGSMITH_API_KEY: "test-key",
      LANGSMITH_ENDPOINT: servers.url,
    });

    await ask();
    await flushTraces();

    const root = servers.runs().find((r) => r.name === "coach_reply")!;
    expect(root.extra?.metadata?.thread_id).toBe("c1");
    expect(root.inputs).toEqual({ message: "Have I talked about FOMO before?", turns: 1 });
    expect(root.outputs).toEqual({ reply: "Yes: you bought DOGE out of FOMO." });
  });

  it("sends nothing when tracing is not switched on", async () => {
    restoreEnv = withEnv({ ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: servers.url });

    const reply = await ask();
    await flushTraces();

    expect(reply).toBe("Yes: you bought DOGE out of FOMO.");
    expect(servers.modelRequests).toHaveLength(2);
    expect(servers.runs()).toEqual([]);
  });
});

describe("provider tracing (record, review, distill and the other one-shot calls)", () => {
  it("names the trace after the task and nests the model call under it", async () => {
    restoreEnv = withEnv({
      ANTHROPIC_API_KEY: "test-key",
      ANTHROPIC_BASE_URL: servers.url,
      LANGSMITH_TRACING: "true",
      LANGSMITH_API_KEY: "test-key",
      LANGSMITH_ENDPOINT: servers.url,
    });
    servers.modelReplies.length = 0;
    servers.modelReplies.push(anthropicText('{"followUpQuestions":["Why now?"],"summary":"Bought NVDA."}'));

    const provider = await getProvider();
    const result = await provider.completeRecord({ assetName: "NVDA" });
    await flushTraces();

    expect(result).toEqual({ followUpQuestions: ["Why now?"], summary: "Bought NVDA." });
    const runs = servers.runs();
    const task = runs.find((r) => r.name === "completeRecord")!;
    expect(task.run_type).toBe("chain");
    expect(runs.filter((r) => r.parent_run_id === task.id).map((r) => r.run_type)).toEqual(["llm"]);
  });

  it("returns the provider untouched when tracing is off", async () => {
    restoreEnv = withEnv({ ANTHROPIC_API_KEY: "test-key", ANTHROPIC_BASE_URL: servers.url });
    servers.modelReplies.length = 0;
    servers.modelReplies.push(anthropicText('{"followUpQuestions":[],"summary":"s"}'));

    const provider = await getProvider();
    await provider.completeRecord({ assetName: "NVDA" });
    await flushTraces();

    expect(servers.runs()).toEqual([]);
  });
});
