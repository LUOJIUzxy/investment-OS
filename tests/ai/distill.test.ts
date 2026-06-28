import { describe, it, expect } from "vitest";
import { FallbackProvider } from "@/lib/ai/fallback";
import { DistillResultSchema, type DistillContext } from "@/lib/ai/provider";

const ai = new FallbackProvider();
const emptyContext: DistillContext = { relatedInsights: [] };

describe("FallbackProvider.distillConversation", () => {
  it("produces a schema-valid result with >=1 insight from a substantive reflection", async () => {
    const r = await ai.distillConversation(
      {
        messages: [
          {
            role: "USER",
            content:
              "I finally understand that compounding is not only about return rate and time; one speculative gambling mistake can interrupt the whole process and reset the game.",
          },
        ],
      },
      emptyContext,
    );
    expect(DistillResultSchema.safeParse(r).success).toBe(true);
    expect(r.insights.length).toBeGreaterThanOrEqual(1);
    expect(r.conversationSummary.length).toBeGreaterThan(0);
    expect(r.insights[0].source).toBe("CONVERSATION");
  });

  it("returns empty insights for a low-signal conversation (FR-15)", async () => {
    const r = await ai.distillConversation(
      {
        messages: [
          { role: "USER", content: "hi" },
          { role: "ASSISTANT", content: "Hello — what's on your mind?" },
        ],
      },
      emptyContext,
    );
    expect(r.insights).toEqual([]);
    expect(DistillResultSchema.safeParse(r).success).toBe(true);
  });

  it("skips a near-duplicate of an existing insight (FR-13 dedup)", async () => {
    const reflection =
      "Protecting the compounding process matters more than chasing the highest possible return in any single year of investing.";
    const r = await ai.distillConversation(
      { messages: [{ role: "USER", content: reflection }] },
      {
        relatedInsights: [
          {
            id: "i1",
            title:
              "Protecting the compounding process matters more than chasing the highest possible return",
            content: "...",
          },
        ],
      },
    );
    expect(r.insights.length).toBe(0);
  });

  it("adds no buy/sell or price-prediction advice of its own", async () => {
    const r = await ai.distillConversation(
      {
        messages: [
          {
            role: "USER",
            content:
              "I keep entering positions out of FOMO during high-volume climax days and then regret it the next morning when the move fades.",
          },
        ],
      },
      emptyContext,
    );
    const joined = JSON.stringify(r).toLowerCase();
    expect(/\bbuy\b|\bsell\b/.test(joined)).toBe(false);
  });
});
