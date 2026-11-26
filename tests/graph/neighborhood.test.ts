import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createLink } from "@/lib/storage/knowledgeLinks";
import { fetchNeighborhood } from "@/lib/graph/neighborhood";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentSkill.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
  await prisma.investmentReview.deleteMany();
  await prisma.investmentAction.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.conversation.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function seedInsight(id: string, title: string) {
  return prisma.investmentInsight.create({
    data: { id, title, content: "test", source: "MANUAL", status: "DRAFT" },
  });
}
async function seedSkill(id: string, name: string) {
  return prisma.investmentSkill.create({
    data: {
      id,
      name,
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
      version: 1,
    },
  });
}

describe("fetchNeighborhood", () => {
  it("returns 1-hop neighbor in the same view as a node", async () => {
    await seedInsight("i1", "Buy low thesis");
    await seedSkill("s1", "Value entry");
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "SKILL",
      targetId: "s1",
      relationType: "SUPPORTS",
    });
    const payload = await fetchNeighborhood("INSIGHT", "i1", "knowledge");
    expect(payload.focalNode.nodeId).toBe("i1");
    expect(payload.focalNode.label).toBe("Buy low thesis");
    expect(payload.nodes.some((n) => n.nodeId === "s1")).toBe(true);
    expect(payload.edges).toHaveLength(1);
    expect(payload.edges[0].relationType).toBe("SUPPORTS");
  });

  it("excludes a neighbor whose nodeType is not in the active view's eligibleNodeTypes", async () => {
    await seedInsight("i1", "Buy low thesis");
    // CONVERSATION is not in knowledge view eligible types
    await prisma.conversation.create({ data: { id: "c1", title: "Chat" } });
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "INSIGHT",
      targetId: "i1",
      relationType: "PRODUCED",
    });
    const payload = await fetchNeighborhood("INSIGHT", "i1", "knowledge");
    expect(payload.nodes.some((n) => n.nodeType === "CONVERSATION")).toBe(
      false,
    );
  });

  it("respects depth budget (depthBudget=2 in knowledge view but stops at 1 hop if no second hop exists)", async () => {
    await seedInsight("i1", "Thesis A");
    await seedSkill("s1", "Skill A");
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "SKILL",
      targetId: "s1",
      relationType: "SUPPORTS",
    });
    const payload = await fetchNeighborhood("INSIGHT", "i1", "knowledge");
    expect(payload.nodes).toHaveLength(1);
  });

  it("collects a 2-hop neighbor within the depth budget", async () => {
    await seedInsight("i1", "Thesis A");
    await seedSkill("s1", "Skill A");
    await prisma.investmentPrinciple.create({
      data: { id: "p1", title: "Principle A", content: "test" },
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "SKILL",
      targetId: "s1",
      relationType: "SUPPORTS",
    });
    await createLink({
      sourceType: "SKILL",
      sourceId: "s1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "IMPLEMENTS",
    });
    const payload = await fetchNeighborhood("INSIGHT", "i1", "knowledge");
    expect(payload.nodes.some((n) => n.nodeId === "p1")).toBe(true);
    expect(payload.edges).toHaveLength(2);
  });

  it("always returns the focal node even if it has no eligible neighbors", async () => {
    await seedInsight("i1", "Isolated insight");
    const payload = await fetchNeighborhood("INSIGHT", "i1", "knowledge");
    expect(payload.focalNode.nodeId).toBe("i1");
    expect(payload.nodes).toHaveLength(0);
    expect(payload.edges).toHaveLength(0);
  });
});
