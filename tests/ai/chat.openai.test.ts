import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const createMock = vi.fn();
vi.mock("openai", () => ({
  default: class {
    chat = { completions: { create: createMock } };
  },
}));
vi.mock("@/lib/ai/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/config")>()),
  getAIConfig: async () => ({
    anthropicApiKey: null,
    openaiApiKey: "test-key-not-real",
    selectedModel: "gpt-4o",
  }),
}));

import { chatReply } from "@/lib/ai/chat";
import type { RelevantMemoryContext } from "@/lib/memory";

const emptyMem: RelevantMemoryContext = {
  principles: [],
  insights: [],
  skills: [],
  mistakePatterns: [],
};

const withInsight: RelevantMemoryContext = {
  ...emptyMem,
  insights: [
    { id: "i1", title: "Protect the compounding process", content: "..." },
  ],
};

beforeEach(() => {
  createMock.mockReset();
  createMock.mockResolvedValue({
    choices: [{ message: { role: "assistant", content: "ok" } }],
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("chatReply (OpenAI model)", () => {
  it("keeps memory out of the system message and appends it to the latest user turn", async () => {
    await chatReply(
      [
        { role: "USER", content: "hello" },
        { role: "ASSISTANT", content: "hi there" },
        { role: "USER", content: "meme coin fomo" },
      ],
      withInsight,
    );
    const { messages } = createMock.mock.calls[0][0];
    expect(messages).toHaveLength(4);
    expect(messages[0].role).toBe("system");
    expect(messages[0].content).toMatch(/reflective coach/i);
    expect(messages[0].content).not.toMatch(/Protect the compounding process/);
    expect(messages[1]).toEqual({ role: "user", content: "hello" });
    expect(messages[2]).toEqual({ role: "assistant", content: "hi there" });
    expect(messages[3].role).toBe("user");
    expect(messages[3].content[0]).toEqual({
      type: "text",
      text: "meme coin fomo",
    });
    expect(messages[3].content[1].text).toMatch(
      /Insight: Protect the compounding process/,
    );
  });

  it("reports how many prompt tokens were cached", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    createMock.mockResolvedValue({
      choices: [{ message: { role: "assistant", content: "ok" } }],
      usage: {
        prompt_tokens: 3000,
        completion_tokens: 50,
        total_tokens: 3050,
        prompt_tokens_details: { cached_tokens: 2048 },
      },
    });
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    expect(info).toHaveBeenCalledWith("[chat] prompt tokens", {
      cacheRead: 2048,
      cacheWrite: 0,
      uncached: 952,
      turnsSent: 1,
    });
  });
});
