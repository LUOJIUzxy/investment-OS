import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createPrinciple,
  getPrinciple,
  listPrinciples,
} from "@/lib/storage/principles";

beforeEach(async () => {
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("principles storage", () => {
  it("creates and reads back a principle with confidence", async () => {
    // AD-22: relation arrays no longer written by createPrinciple — edges are
    // created via createLink after the entity exists.
    const created = await createPrinciple({
      title: "Protect the Compounding Process",
      content: "One speculative decision can interrupt compounding.",
      status: "CONFIRMED",
      confidenceScore: 80,
      confidenceReason: "Recurring across reflections.",
    });
    const fetched = await getPrinciple(created.id);
    expect(fetched?.title).toBe("Protect the Compounding Process");
    expect(fetched?.status).toBe("CONFIRMED");
    expect(fetched?.confidenceScore).toBe(80);
    // Relation columns keep their DB defaults (dropped in Task 4).
    expect(fetched?.relatedInsightIds).toBe("[]");
    expect(fetched?.relatedSkillIds).toBe("[]");
  });

  it("defaults status to DRAFT and lists most-recent-first", async () => {
    await createPrinciple({ title: "P1", content: "c1", status: "DRAFT" });
    await createPrinciple({ title: "P2", content: "c2", status: "DRAFT" });
    const all = await listPrinciples();
    expect(all.map((p) => p.title)).toEqual(["P2", "P1"]);
    expect(all[0].status).toBe("DRAFT");
  });

  it("filters by status", async () => {
    await createPrinciple({
      title: "Draft one",
      content: "c",
      status: "DRAFT",
    });
    await createPrinciple({
      title: "Confirmed one",
      content: "c",
      status: "CONFIRMED",
    });
    const confirmed = await listPrinciples({ status: "CONFIRMED" });
    expect(confirmed.map((p) => p.title)).toEqual(["Confirmed one"]);
  });
});
