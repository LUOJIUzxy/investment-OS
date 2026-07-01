import { describe, it, expect } from "vitest";
import { DistillResultSchema } from "@/lib/ai/provider";

const base = {
  conversationSummary: "s",
  insights: [],
  skills: [],
  journals: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  updatesToExistingKnowledge: [],
};

describe("DistillResultSchema suggestedLinks", () => {
  it("accepts a suggestedLink carrying relationType + confidenceScore", () => {
    const parsed = DistillResultSchema.parse({
      ...base,
      suggestedLinks: [
        {
          sourceType: "INSIGHT",
          sourceId: "i1",
          targetType: "PRINCIPLE",
          targetId: "p1",
          relationType: "SUPPORTS",
          confidenceScore: 65,
          reason: "grounds the principle",
        },
      ],
    });
    expect(parsed.suggestedLinks[0].relationType).toBe("SUPPORTS");
    expect(parsed.suggestedLinks[0].confidenceScore).toBe(65);
  });

  it("still accepts a suggestedLink WITHOUT relationType/confidenceScore (back-compat)", () => {
    const parsed = DistillResultSchema.parse({
      ...base,
      suggestedLinks: [
        {
          sourceType: "INSIGHT",
          sourceId: "i1",
          targetType: "SKILL",
          targetId: "s1",
          reason: "r",
        },
      ],
    });
    expect(parsed.suggestedLinks[0].relationType).toBeUndefined();
  });
});
