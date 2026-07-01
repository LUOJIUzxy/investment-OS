import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { DistillResultSchema } from "@/lib/ai/provider";
import { createLink } from "@/lib/storage/knowledgeLinks";

const base = {
  conversationSummary: "s",
  insights: [],
  skills: [],
  journals: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  suggestedLinks: [],
};

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("Phase 3 contract", () => {
  it("DistillResultSchema accepts an update with confidenceScore + targetTitle", () => {
    const parsed = DistillResultSchema.parse({
      ...base,
      updatesToExistingKnowledge: [
        {
          targetType: "INSIGHT",
          targetId: "i1",
          targetTitle: "Protect compounding",
          updateType: "APPEND",
          proposedChange: "speculation interrupts it",
          reason: "extends the existing insight",
          confidenceScore: 72,
        },
      ],
    });
    expect(parsed.updatesToExistingKnowledge[0].confidenceScore).toBe(72);
    expect(parsed.updatesToExistingKnowledge[0].targetTitle).toBe(
      "Protect compounding",
    );
  });

  it("still accepts an update WITHOUT the new optional fields (back-compat)", () => {
    const parsed = DistillResultSchema.parse({
      ...base,
      updatesToExistingKnowledge: [
        {
          targetType: "SKILL",
          targetId: "s1",
          updateType: "CONFIRM",
          proposedChange: "x",
          reason: "y",
        },
      ],
    });
    expect(
      parsed.updatesToExistingKnowledge[0].confidenceScore,
    ).toBeUndefined();
  });

  it("CONVERSATION DEPRECATES INSIGHT is a legal edge", async () => {
    const link = await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "INSIGHT",
      targetId: "i1",
      relationType: "DEPRECATES",
    });
    expect(link.relationType).toBe("DEPRECATES");
  });
});
