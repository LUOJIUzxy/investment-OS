import { describe, it, expect } from "vitest";
import { FallbackProvider } from "@/lib/ai/fallback";

const fp = new FallbackProvider();

describe("FallbackProvider proposes updates for near-duplicates", () => {
  it("emits an APPEND update for a message matching an existing insight", async () => {
    const conversation = {
      id: "c1",
      title: "t",
      messages: [
        {
          role: "USER",
          content:
            "Protect the compounding process — one speculative bet resets it and undoes years of discipline.",
        },
      ],
    };
    const existing = {
      id: "insight-1",
      title: "Protect the compounding process",
      content: "Discipline sustains compounding.",
    };
    const result = await fp.distillConversation(conversation, {
      relatedInsights: [existing],
    });
    const update = result.updatesToExistingKnowledge.find(
      (u) => u.targetId === "insight-1",
    );
    expect(update).toBeDefined();
    expect(update?.updateType).toBe("APPEND");
    expect(update?.targetType).toBe("INSIGHT");
    // near-duplicate is folded into the update, NOT emitted as a new insight
    expect(
      result.insights.some((i) =>
        i.title.toLowerCase().includes("protect the compounding"),
      ),
    ).toBe(false);
  });

  it("still creates a new insight for novel content", async () => {
    const conversation = {
      id: "c2",
      title: "t",
      messages: [
        {
          role: "USER",
          content:
            "I realized position sizing should scale down as conviction falls, not up, to bound regret.",
        },
      ],
    };
    const result = await fp.distillConversation(conversation, {
      relatedInsights: [],
    });
    expect(result.insights.length).toBeGreaterThan(0);
    expect(result.updatesToExistingKnowledge.length).toBe(0);
  });
});
