import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createPrinciple } from "@/lib/storage/principles";
import { findRelatedPrinciples } from "@/lib/search";

beforeEach(async () => {
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("findRelatedPrinciples", () => {
  it("returns keyword-overlapping principles, excludes unrelated", async () => {
    await createPrinciple({
      title: "Protect the compounding process",
      content: "A speculative bet can interrupt compounding.",
      status: "CONFIRMED",
    });
    await createPrinciple({
      title: "Keep a cash buffer",
      content: "Dry powder avoids forced selling.",
      status: "DRAFT",
    });
    const related = await findRelatedPrinciples({
      q: "speculative bet interrupts compounding",
    });
    expect(related.map((p) => p.title)).toContain(
      "Protect the compounding process",
    );
    expect(related.map((p) => p.title)).not.toContain("Keep a cash buffer");
  });
});
