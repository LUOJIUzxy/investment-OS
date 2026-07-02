import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createPrinciple,
  getPrinciple,
  listPrinciples,
  revisePrinciple,
  updatePrincipleMeta,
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

  it("filtered list does not return superseded rows (leak guard)", async () => {
    const v1 = await createPrinciple({
      title: "P",
      content: "c",
      status: "DRAFT",
    });
    const v2 = await revisePrinciple(v1.id, {
      title: "P",
      content: "c v2",
      status: "DRAFT",
    });
    // set v2 status to CONFIRMED — v1 remains DRAFT but is superseded
    await updatePrincipleMeta(v2.id, { status: "CONFIRMED" });
    const drafts = await listPrinciples({ status: "DRAFT" });
    // v1 is DRAFT but superseded by v2 — must not appear
    expect(drafts.map((p) => p.id)).not.toContain(v1.id);
    // v2 is now CONFIRMED so also not in DRAFT list
    expect(drafts.map((p) => p.id)).not.toContain(v2.id);
  });
});
