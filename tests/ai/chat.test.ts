import { describe, it, expect, vi, beforeEach } from "vitest";

const createMock = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: createMock };
  },
}));

import { chatReply } from "@/lib/ai/chat";
import type { RelevantMemoryContext } from "@/lib/memory";

const emptyMem: RelevantMemoryContext = {
  insights: [],
  principles: [],
  skills: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  conversations: [],
};

beforeEach(() => {
  createMock.mockReset();
  createMock.mockResolvedValue({ content: [{ type: "text", text: "ok" }] });
});

describe("chatReply", () => {
  it("uses the discuss coach prompt (not strict-JSON SYSTEM_TONE)", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    const arg = createMock.mock.calls[0][0];
    expect(arg.system).toMatch(/reflective coach/i);
    expect(arg.system).not.toMatch(/strict JSON/i);
  });

  it("injects relevant memory into the system prompt", async () => {
    await chatReply([{ role: "USER", content: "meme coin fomo" }], {
      ...emptyMem,
      insights: [
        { id: "i1", title: "Protect the compounding process", content: "..." },
      ],
    });
    const arg = createMock.mock.calls[0][0];
    expect(arg.system).toMatch(/Protect the compounding process/);
  });
});
