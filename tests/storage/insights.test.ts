import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createInsight,
  getInsight,
  listInsights,
  reviseInsight,
  updateInsightMeta,
  deleteInsight,
} from "@/lib/storage/insights";

beforeEach(async () => {
  await prisma.investmentInsight.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("insights storage", () => {
  it("creates and round-trips an insight with scalars + tags", async () => {
    // AD-22: relation arrays no longer written by createInsight — edges are
    // created via createLink by the route after the entity exists.
    const i = await createInsight({
      title: "Protect compounding",
      content: "A single speculative action can interrupt compounding.",
      source: "CONVERSATION",
      status: "GROWING",
      confidence: 4,
      tags: ["compounding"],
    });
    const got = await getInsight(i.id);
    expect(got?.title).toBe("Protect compounding");
    expect(got?.status).toBe("GROWING");
    expect(got?.confidence).toBe(4);
    expect(got?.tags.map((t) => t.name)).toEqual(["compounding"]);
  });

  it("filters by status and source", async () => {
    await createInsight({
      title: "A",
      content: "x",
      source: "CONVERSATION",
      status: "DRAFT",
    });
    await createInsight({
      title: "B",
      content: "y",
      source: "MANUAL",
      status: "CONFIRMED",
    });
    expect(
      (await listInsights({ status: "CONFIRMED" })).map((i) => i.title),
    ).toEqual(["B"]);
    expect(
      (await listInsights({ source: "CONVERSATION" })).map((i) => i.title),
    ).toEqual(["A"]);
  });

  it("updates status via updateInsightMeta (in-place lifecycle)", async () => {
    const i = await createInsight({
      title: "T",
      content: "c",
      source: "MANUAL",
      status: "DRAFT",
    });
    const u = await updateInsightMeta(i.id, {
      status: "CONFIRMED",
    });
    expect(u.status).toBe("CONFIRMED");
    expect(u.id).toBe(i.id); // same row, no new version
  });

  it("deletes an insight", async () => {
    const i = await createInsight({
      title: "T",
      content: "c",
      source: "MANUAL",
      status: "DRAFT",
    });
    await deleteInsight(i.id);
    expect(await getInsight(i.id)).toBeNull();
  });

  it("filtered list does not return superseded rows (leak guard)", async () => {
    const v1 = await createInsight({
      title: "T",
      content: "c",
      source: "MANUAL",
      status: "DRAFT",
    });
    const v2 = await reviseInsight(v1.id, {
      title: "T",
      content: "c v2",
      source: "MANUAL",
      status: "DRAFT",
    });
    // set v2 status to CONFIRMED — v1 remains DRAFT but is superseded
    await updateInsightMeta(v2.id, { status: "CONFIRMED" });
    const drafts = await listInsights({ status: "DRAFT" });
    // v1 is DRAFT but superseded by v2 — must not appear
    expect(drafts.map((i) => i.id)).not.toContain(v1.id);
    // v2 is now CONFIRMED so also not in DRAFT list
    expect(drafts.map((i) => i.id)).not.toContain(v2.id);
  });
});
