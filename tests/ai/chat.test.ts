import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const createMock = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: createMock };
  },
}));

import { chatReply, type ChatTurn } from "@/lib/ai/chat";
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

/** m0 (USER), m1 (ASSISTANT), … ending on a USER turn when n is odd. */
function alternating(n: number): ChatTurn[] {
  return Array.from({ length: n }, (_, i) => ({
    role: i % 2 === 0 ? "USER" : "ASSISTANT",
    content: `m${i}`,
  }));
}

beforeEach(() => {
  createMock.mockReset();
  createMock.mockResolvedValue({ content: [{ type: "text", text: "ok" }] });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("chatReply", () => {
  it("uses the discuss coach prompt (not strict-JSON SYSTEM_TONE)", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    const system = JSON.stringify(createMock.mock.calls[0][0].system);
    expect(system).toMatch(/reflective coach/i);
    expect(system).not.toMatch(/strict JSON/i);
  });

  it("sends the same system prompt whatever memory was retrieved", async () => {
    // Memory in the system prompt changes the first bytes of every request,
    // so nothing after it can ever be read from the prompt cache.
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    await chatReply([{ role: "USER", content: "hello" }], withInsight);
    const [first, second] = createMock.mock.calls.map((c) => c[0].system);
    expect(second).toEqual(first);
    expect(JSON.stringify(second)).not.toMatch(
      /Protect the compounding process/,
    );
  });

  it("marks the system prompt as a cache breakpoint", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    const system = createMock.mock.calls[0][0].system;
    expect(system).toHaveLength(1);
    expect(system[0].cache_control).toEqual({ type: "ephemeral" });
  });

  it("puts relevant memory after the user's text in the latest turn", async () => {
    await chatReply([{ role: "USER", content: "meme coin fomo" }], withInsight);
    const { messages } = createMock.mock.calls[0][0];
    expect(messages).toHaveLength(1);
    expect(messages[0].role).toBe("user");
    expect(messages[0].content).toHaveLength(2);
    expect(messages[0].content[0]).toEqual({
      type: "text",
      text: "meme coin fomo",
      cache_control: { type: "ephemeral" },
    });
    expect(messages[0].content[1].type).toBe("text");
    expect(messages[0].content[1].text).toMatch(
      /Insight: Protect the compounding process/,
    );
    expect(messages[0].content[1].cache_control).toBeUndefined();
  });

  it("sends no memory block when nothing was retrieved", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    const { messages } = createMock.mock.calls[0][0];
    expect(messages[0].content).toEqual([
      {
        type: "text",
        text: "hello",
        cache_control: { type: "ephemeral" },
      },
    ]);
  });

  it("replays earlier turns as plain text, with the one breakpoint on the latest user text", async () => {
    // Earlier turns must render identically on every request (no memory, no
    // marker) or the cached prefix stops matching from that turn onward.
    await chatReply(
      [
        { role: "USER", content: "hello" },
        { role: "ASSISTANT", content: "hi there" },
        { role: "USER", content: "meme coin fomo" },
      ],
      withInsight,
    );
    const { messages } = createMock.mock.calls[0][0];
    expect(messages[0]).toEqual({
      role: "user",
      content: [{ type: "text", text: "hello" }],
    });
    expect(messages[1]).toEqual({
      role: "assistant",
      content: [{ type: "text", text: "hi there" }],
    });
    expect(messages[2].content[0]).toEqual({
      type: "text",
      text: "meme coin fomo",
      cache_control: { type: "ephemeral" },
    });
  });

  it("drops old history a batch at a time so the prefix holds between prunes", async () => {
    await chatReply(alternating(45), emptyMem);
    await chatReply(alternating(47), emptyMem);
    const [a, b] = createMock.mock.calls.map((c) => c[0].messages);
    expect(a).toHaveLength(25);
    expect(a[0].content[0].text).toBe("m20");
    expect(b).toHaveLength(27);
    expect(b[0].content[0].text).toBe("m20");
  });

  it("reports how many prompt tokens were cached", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    createMock.mockResolvedValue({
      content: [{ type: "text", text: "ok" }],
      usage: {
        input_tokens: 12,
        output_tokens: 7,
        cache_creation_input_tokens: 340,
        cache_read_input_tokens: 5600,
      },
    });
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    expect(info).toHaveBeenCalledWith("[chat] prompt tokens", {
      cacheRead: 5600,
      cacheWrite: 340,
      uncached: 12,
      turnsSent: 1,
    });
  });
});
