import { describe, it, expect, vi, beforeEach } from "vitest";

const mockCreate = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: vi.fn().mockImplementation(() => ({
    messages: { create: mockCreate },
  })),
}));

import { AnthropicProvider } from "@/lib/ai/anthropic";
import { DistillResultSchema, type DistillContext } from "@/lib/ai/provider";

const ai = new AnthropicProvider();
const ctx: DistillContext = { relatedInsights: [] };
const convo = {
  messages: [
    {
      role: "USER",
      content:
        "I realized a single speculative bet can reset my whole compounding process, so process discipline matters more than chasing return.",
    },
  ],
};

function textResponse(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

beforeEach(() => vi.clearAllMocks());

describe("AnthropicProvider.distillConversation", () => {
  it("parses a valid model response", async () => {
    const valid = {
      conversationSummary: "Reflection on protecting the compounding process.",
      insights: [
        {
          title: "Protect the compounding process",
          content: "One speculative bet can reset the game.",
        },
      ],
      skills: [],
      journals: [],
      mistakePatterns: [],
      actions: [],
      reviews: [],
      suggestedLinks: [],
      updatesToExistingKnowledge: [],
    };
    mockCreate.mockResolvedValue(textResponse(JSON.stringify(valid)));
    const r = await ai.distillConversation(convo, ctx);
    expect(DistillResultSchema.safeParse(r).success).toBe(true);
    expect(r.insights[0].title).toBe("Protect the compounding process");
  });

  it("falls back to a schema-valid result when the SDK throws", async () => {
    mockCreate.mockRejectedValue(new Error("network"));
    const r = await ai.distillConversation(convo, ctx);
    expect(DistillResultSchema.safeParse(r).success).toBe(true);
  });

  it("falls back when the SDK returns non-JSON", async () => {
    mockCreate.mockResolvedValue(
      textResponse("here are some thoughts, not json"),
    );
    const r = await ai.distillConversation(convo, ctx);
    expect(DistillResultSchema.safeParse(r).success).toBe(true);
  });
});
