import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, getInsight } from "@/lib/storage/insights";
import { applyKnowledgeUpdate } from "@/lib/storage/knowledgeUpdates";
import { getLinksFor } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function seedInsight() {
  return createInsight({
    title: "Protect compounding",
    content: "Discipline sustains it.",
    source: "MANUAL",
    status: "GROWING",
  });
}

describe("applyKnowledgeUpdate (INSIGHT)", () => {
  it("APPEND appends to content and adds a CONVERSATION UPDATES INSIGHT edge", async () => {
    const ins = await seedInsight();
    const res = await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: ins.id,
      updateType: "APPEND",
      proposedChange: "Speculation interrupts it.",
      conversationId: "c1",
    });
    expect(res.ok).toBe(true);
    const after = await getInsight(ins.id);
    expect(after?.content).toContain("Discipline sustains it.");
    expect(after?.content).toContain("Speculation interrupts it.");
    const links = await getLinksFor("INSIGHT", ins.id);
    expect(
      links.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.relationType === "UPDATES",
      ),
    ).toBe(true);
  });

  it("CONFIRM advances status and raises confidenceScore + CONFIRMS edge", async () => {
    const ins = await seedInsight();
    await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: ins.id,
      updateType: "CONFIRM",
      proposedChange: "reaffirmed",
      confidenceScore: 85,
      conversationId: "c1",
    });
    const after = await getInsight(ins.id);
    expect(after?.status).toBe("CONFIRMED");
    expect(after?.confidenceScore).toBe(85);
    const links = await getLinksFor("INSIGHT", ins.id);
    expect(
      links.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.relationType === "CONFIRMS",
      ),
    ).toBe(true);
  });

  it("DEPRECATE marks (never deletes) + DEPRECATES edge", async () => {
    const ins = await seedInsight();
    await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: ins.id,
      updateType: "DEPRECATE",
      proposedChange: "superseded by a better framing",
      conversationId: "c1",
    });
    const after = await getInsight(ins.id);
    expect(after).not.toBeNull(); // node still exists
    expect(after?.status).toBe("DEPRECATED");
    expect(after?.deprecatedAt).toBeTruthy();
    const links = await getLinksFor("INSIGHT", ins.id);
    expect(
      links.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.relationType === "DEPRECATES",
      ),
    ).toBe(true);
  });

  it("rejects an unsupported (targetType, updateType) pair", async () => {
    const res = await applyKnowledgeUpdate({
      targetType: "SKILL",
      targetId: "s1",
      updateType: "APPEND",
      proposedChange: "x",
      conversationId: "c1",
    });
    expect(res.ok).toBe(false);
  });
});
