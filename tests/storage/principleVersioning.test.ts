import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createPrinciple,
  revisePrinciple,
  updatePrincipleMeta,
  getPrinciple,
  listPrinciples,
} from "@/lib/storage/principles";
import { createLink, getLinksFor } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => prisma.$disconnect());

describe("principle versioning (AD-23)", () => {
  it("revisePrinciple creates a new non-destructive version and carries edges forward", async () => {
    const v1 = await createPrinciple({
      title: "T",
      content: "original",
      status: "DRAFT",
    });
    // INSIGHT SUPPORTS PRINCIPLE is a legal edge (see LEGAL_EDGES in types.ts)
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: v1.id,
      relationType: "SUPPORTS",
    });

    const v2 = await revisePrinciple(v1.id, {
      title: "T",
      content: "revised",
      status: "DRAFT",
    });

    expect(v2.id).not.toBe(v1.id);
    expect(v2.version).toBe(2);
    expect(v2.previousVersionId).toBe(v1.id);
    // prior version retained, unchanged content (non-destructive)
    const prior = await getPrinciple(v1.id);
    expect(prior?.content).toBe("original");
    // edges carried forward onto the new version
    expect(
      (await getLinksFor("PRINCIPLE", v2.id)).some(
        (l) => l.sourceId === "i1" && l.relationType === "SUPPORTS",
      ),
    ).toBe(true);
  });

  it("listPrinciples returns only current versions", async () => {
    const v1 = await createPrinciple({
      title: "A",
      content: "a",
      status: "DRAFT",
    });
    const v2 = await revisePrinciple(v1.id, {
      title: "A",
      content: "a2",
      status: "DRAFT",
    });
    const ids = (await listPrinciples()).map((p) => p.id);
    expect(ids).toContain(v2.id);
    expect(ids).not.toContain(v1.id);
  });

  it("updatePrincipleMeta changes lifecycle in place without a new version", async () => {
    const v1 = await createPrinciple({
      title: "T",
      content: "c",
      status: "DRAFT",
    });
    const updated = await updatePrincipleMeta(v1.id, {
      confidenceScore: 80,
      status: "CONFIRMED",
    });
    expect(updated.id).toBe(v1.id);
    expect(updated.confidenceScore).toBe(80);
    expect(updated.status).toBe("CONFIRMED");
  });
});
