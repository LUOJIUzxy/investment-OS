import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createLink,
  getLinksFor,
  deleteLinksFor,
} from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("knowledgeLinks storage", () => {
  it("creates a legal semantic edge with reason + confidenceScore", async () => {
    const link = await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
      reason: "the insight grounds the principle",
      confidenceScore: 70,
    });
    expect(link.id).toBeTruthy();
    expect(link.relationType).toBe("SUPPORTS");
    expect(link.confidenceScore).toBe(70);
  });

  it("rejects an illegal (source, relation, target) triple", async () => {
    await expect(
      createLink({
        sourceType: "CONVERSATION",
        sourceId: "c1",
        targetType: "SKILL",
        targetId: "s1",
        relationType: "IMPLEMENTS", // not a legal triple
      }),
    ).rejects.toThrow(/not a legal/i);
  });

  it("allows RELATED_TO between any two types (allow-list exempt)", async () => {
    const link = await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "SKILL",
      targetId: "s1",
      relationType: "RELATED_TO",
    });
    expect(link.relationType).toBe("RELATED_TO");
  });

  it("rejects a self-link", async () => {
    await expect(
      createLink({
        sourceType: "INSIGHT",
        sourceId: "i1",
        targetType: "INSIGHT",
        targetId: "i1",
        relationType: "RELATED_TO",
      }),
    ).rejects.toThrow(/self/i);
  });

  it("is idempotent on the unique key (no duplicate rows)", async () => {
    const a = await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    const b = await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    expect(b.id).toBe(a.id);
    expect(await prisma.knowledgeLink.count()).toBe(1);
  });

  it("getLinksFor returns links where the node is source OR target", async () => {
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "INSIGHT",
      targetId: "i1",
      relationType: "PRODUCED",
    });
    const links = await getLinksFor("INSIGHT", "i1");
    expect(links).toHaveLength(2); // one outbound, one inbound
  });

  it("deleteLinksFor removes all edges touching a node", async () => {
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    const n = await deleteLinksFor("INSIGHT", "i1");
    expect(n).toBe(1);
    expect(await prisma.knowledgeLink.count()).toBe(0);
  });

  it("INSIGHT SUPPORTS SKILL is a legal edge", async () => {
    const link = await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "SKILL",
      targetId: "s1",
      relationType: "SUPPORTS",
    });
    expect(link.id).toBeTruthy();
  });

  it("INSIGHT PRODUCED ACTION is a legal edge", async () => {
    const link = await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "ACTION",
      targetId: "a1",
      relationType: "PRODUCED",
    });
    expect(link.id).toBeTruthy();
  });

  it("REVIEW DERIVED_FROM ACTION is a legal edge", async () => {
    const link = await createLink({
      sourceType: "REVIEW",
      sourceId: "r1",
      targetType: "ACTION",
      targetId: "a1",
      relationType: "DERIVED_FROM",
    });
    expect(link.id).toBeTruthy();
  });

  it("INSIGHT DERIVED_FROM REVIEW is still illegal", async () => {
    await expect(
      createLink({
        sourceType: "INSIGHT",
        sourceId: "i1",
        targetType: "REVIEW",
        targetId: "r1",
        relationType: "DERIVED_FROM",
      }),
    ).rejects.toThrow(/not a legal/i);
  });
});
