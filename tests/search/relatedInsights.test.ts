import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { findRelatedInsights } from "@/lib/search";
import { DISTILL_MESSAGE_WINDOW } from "@/lib/ai/provider";

beforeEach(async () => {
  await prisma.investmentInsight.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("findRelatedInsights", () => {
  it("returns overlapping insights and excludes unrelated ones", async () => {
    await createInsight({
      title: "Protect the compounding process",
      content:
        "A speculative bet can interrupt compounding and reset the game.",
      source: "CONVERSATION",
      status: "GROWING",
    });
    await createInsight({
      title: "Cash buffer for drawdowns",
      content: "Keep dry powder so forced selling never happens.",
      source: "MANUAL",
      status: "DRAFT",
    });
    const related = await findRelatedInsights({
      q: "compounding process speculative",
    });
    expect(related.map((r) => r.title)).toContain(
      "Protect the compounding process",
    );
    expect(related.map((r) => r.title)).not.toContain(
      "Cash buffer for drawdowns",
    );
  });

  it("DISTILL_MESSAGE_WINDOW is a positive integer", () => {
    expect(Number.isInteger(DISTILL_MESSAGE_WINDOW)).toBe(true);
    expect(DISTILL_MESSAGE_WINDOW).toBeGreaterThan(0);
  });
});
