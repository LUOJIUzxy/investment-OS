import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createInsight,
  getInsight,
  listInsights,
  updateInsight,
  deleteInsight,
} from "@/lib/storage/insights";
import { parseIds } from "@/lib/storage/json";

beforeEach(async () => {
  await prisma.investmentInsight.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("insights storage", () => {
  it("creates and round-trips an insight with relation arrays + tags", async () => {
    const i = await createInsight({
      title: "Protect compounding",
      content: "A single speculative action can interrupt compounding.",
      source: "CONVERSATION",
      status: "GROWING",
      confidence: 4,
      tags: ["compounding"],
      relatedConversationIds: ["c1"],
      relatedSkillIds: ["s1", "s2"],
    });
    const got = await getInsight(i.id);
    expect(got?.title).toBe("Protect compounding");
    expect(got?.status).toBe("GROWING");
    expect(parseIds(got!.relatedSkillIds)).toEqual(["s1", "s2"]);
    expect(parseIds(got!.relatedConversationIds)).toEqual(["c1"]);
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

  it("updates status + relation arrays", async () => {
    const i = await createInsight({
      title: "T",
      content: "c",
      source: "MANUAL",
      status: "DRAFT",
    });
    const u = await updateInsight(i.id, {
      status: "CONFIRMED",
      relatedActionIds: ["a1"],
    });
    expect(u.status).toBe("CONFIRMED");
    expect(parseIds(u.relatedActionIds)).toEqual(["a1"]);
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
});
