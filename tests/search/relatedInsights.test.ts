import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, reviseInsight } from "@/lib/storage/insights";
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

  it("excludes superseded (non-deprecated) insights — only the current version surfaces", async () => {
    const v1 = await createInsight({
      title: "Protect the compounding process",
      content:
        "A speculative bet can interrupt compounding and reset the game.",
      source: "CONVERSATION",
      status: "GROWING",
    });
    const v2 = await reviseInsight(v1.id, {
      title: "Protect the compounding process",
      content:
        "A speculative bet can interrupt compounding and reset the game. Revised: avoid speculation during compounding phases.",
      source: "CONVERSATION",
      status: "GROWING",
    });

    const related = await findRelatedInsights({
      q: "compounding process speculative bet",
    });
    expect(related.map((r) => r.id)).toContain(v2.id); // current
    expect(related.map((r) => r.id)).not.toContain(v1.id); // superseded
  });

  it("DISTILL_MESSAGE_WINDOW is a positive integer", () => {
    expect(Number.isInteger(DISTILL_MESSAGE_WINDOW)).toBe(true);
    expect(DISTILL_MESSAGE_WINDOW).toBeGreaterThan(0);
  });
});
