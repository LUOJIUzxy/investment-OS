import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createInsight,
  reviseInsight,
  updateInsightMeta,
  getInsight,
  listInsights,
} from "@/lib/storage/insights";
import { createLink, getLinksFor } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
});
afterAll(async () => prisma.$disconnect());

describe("insight versioning (AD-23)", () => {
  it("reviseInsight creates a new non-destructive version and carries edges forward", async () => {
    const v1 = await createInsight({
      title: "T",
      content: "original",
      source: "MANUAL",
      status: "DRAFT",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: v1.id,
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });

    const v2 = await reviseInsight(v1.id, {
      title: "T",
      content: "revised",
      source: "MANUAL",
      status: "DRAFT",
    });

    expect(v2.id).not.toBe(v1.id);
    expect(v2.version).toBe(2);
    expect(v2.previousVersionId).toBe(v1.id);
    // prior version retained, unchanged content (non-destructive)
    const prior = await getInsight(v1.id);
    expect(prior?.content).toBe("original");
    // edges carried forward onto the new version
    expect(
      (await getLinksFor("INSIGHT", v2.id)).some(
        (l) => l.targetId === "p1" && l.relationType === "SUPPORTS",
      ),
    ).toBe(true);
  });

  it("listInsights returns only current versions", async () => {
    const v1 = await createInsight({
      title: "A",
      content: "a",
      source: "MANUAL",
      status: "DRAFT",
    });
    const v2 = await reviseInsight(v1.id, {
      title: "A",
      content: "a2",
      source: "MANUAL",
      status: "DRAFT",
    });
    const ids = (await listInsights()).map((i) => i.id);
    expect(ids).toContain(v2.id);
    expect(ids).not.toContain(v1.id);
  });

  it("updateInsightMeta changes lifecycle in place without a new version", async () => {
    const v1 = await createInsight({
      title: "T",
      content: "c",
      source: "MANUAL",
      status: "DRAFT",
    });
    const updated = await updateInsightMeta(v1.id, {
      confidenceScore: 80,
      status: "CONFIRMED",
    });
    expect(updated.id).toBe(v1.id);
    expect(updated.confidenceScore).toBe(80);
    expect(updated.status).toBe("CONFIRMED");
  });
});
