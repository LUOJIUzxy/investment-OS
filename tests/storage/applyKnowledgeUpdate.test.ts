import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, getInsight } from "@/lib/storage/insights";
import { createPrinciple, getPrinciple } from "@/lib/storage/principles";
import { createSkill, getSkill } from "@/lib/storage/skills";
import { applyKnowledgeUpdate } from "@/lib/storage/knowledgeUpdates";
import { getLinksFor } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
  await prisma.investmentSkill.deleteMany();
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
  it("APPEND creates a new non-destructive version and adds a CONVERSATION UPDATES INSIGHT edge on the NEW version", async () => {
    const ins = await seedInsight();
    const res = await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: ins.id,
      updateType: "APPEND",
      proposedChange: "Speculation interrupts it.",
      conversationId: "c1",
    });
    expect(res.ok).toBe(true);
    // AD-23: original row is NOT mutated
    const original = await getInsight(ins.id);
    expect(original?.content).toBe("Discipline sustains it.");
    // A new version row carries the appended content
    const newVersion = await prisma.investmentInsight.findFirst({
      where: { previousVersionId: ins.id },
    });
    expect(newVersion).not.toBeNull();
    expect(newVersion?.content).toContain("Discipline sustains it.");
    expect(newVersion?.content).toContain("Speculation interrupts it.");
    // AD-20: Provenance edge targets the NEW version id, not the original
    const linksOnNew = await getLinksFor("INSIGHT", newVersion!.id);
    expect(
      linksOnNew.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.relationType === "UPDATES",
      ),
    ).toBe(true);
    // Original id must NOT carry the UPDATES edge
    const linksOnOriginal = await getLinksFor("INSIGHT", ins.id);
    expect(
      linksOnOriginal.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.relationType === "UPDATES",
      ),
    ).toBe(false);
  });

  it("REVISE creates a new non-destructive version and adds a CONVERSATION UPDATES INSIGHT edge on the NEW version", async () => {
    const ins = await seedInsight();
    const res = await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: ins.id,
      updateType: "REVISE",
      proposedChange: "Consistent discipline, not passive waiting.",
      conversationId: "c2",
    });
    expect(res.ok).toBe(true);
    // AD-23: original row is NOT mutated
    const original = await getInsight(ins.id);
    expect(original?.content).toBe("Discipline sustains it.");
    // New version carries the revised content
    const newVersion = await prisma.investmentInsight.findFirst({
      where: { previousVersionId: ins.id },
    });
    expect(newVersion).not.toBeNull();
    expect(newVersion?.content).toBe(
      "Consistent discipline, not passive waiting.",
    );
    expect(newVersion?.version).toBe(2);
    // AD-20: Provenance edge targets the NEW version id
    const linksOnNew = await getLinksFor("INSIGHT", newVersion!.id);
    expect(
      linksOnNew.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c2" &&
          l.relationType === "UPDATES",
      ),
    ).toBe(true);
    // Original id must NOT carry the UPDATES edge
    const linksOnOriginal = await getLinksFor("INSIGHT", ins.id);
    expect(
      linksOnOriginal.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c2" &&
          l.relationType === "UPDATES",
      ),
    ).toBe(false);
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

describe("applyKnowledgeUpdate (PRINCIPLE)", () => {
  it("APPEND creates a new non-destructive version and adds a CONVERSATION UPDATES PRINCIPLE edge on the NEW version", async () => {
    const principle = await createPrinciple({
      title: "Cut losses quickly",
      content: "Exit when the thesis breaks.",
      status: "DRAFT",
    });
    const res = await applyKnowledgeUpdate({
      targetType: "PRINCIPLE",
      targetId: principle.id,
      updateType: "APPEND",
      proposedChange: "Never average down on broken theses.",
      conversationId: "c1",
    });
    expect(res.ok).toBe(true);
    // AD-23: original row is NOT mutated
    const original = await getPrinciple(principle.id);
    expect(original?.content).toBe("Exit when the thesis breaks.");
    // A new version row carries the appended content
    const newVersion = await prisma.investmentPrinciple.findFirst({
      where: { previousVersionId: principle.id },
    });
    expect(newVersion).not.toBeNull();
    expect(newVersion?.content).toContain("Exit when the thesis breaks.");
    expect(newVersion?.content).toContain(
      "Never average down on broken theses.",
    );
    // AD-20: Provenance edge targets the NEW version id, not the original
    const linksOnNew = await getLinksFor("PRINCIPLE", newVersion!.id);
    expect(
      linksOnNew.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.relationType === "UPDATES",
      ),
    ).toBe(true);
    // Original id must NOT carry the UPDATES edge
    const linksOnOriginal = await getLinksFor("PRINCIPLE", principle.id);
    expect(
      linksOnOriginal.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.relationType === "UPDATES",
      ),
    ).toBe(false);
  });

  it("REVISE creates a new non-destructive version and adds a CONVERSATION UPDATES PRINCIPLE edge on the NEW version", async () => {
    const principle = await createPrinciple({
      title: "Cut losses quickly",
      content: "Exit when the thesis breaks.",
      status: "DRAFT",
    });
    const res = await applyKnowledgeUpdate({
      targetType: "PRINCIPLE",
      targetId: principle.id,
      updateType: "REVISE",
      proposedChange: "Exit decisively when core thesis is disproven.",
      conversationId: "c3",
    });
    expect(res.ok).toBe(true);
    // AD-23: original row is NOT mutated
    const original = await getPrinciple(principle.id);
    expect(original?.content).toBe("Exit when the thesis breaks.");
    // New version carries the revised content
    const newVersion = await prisma.investmentPrinciple.findFirst({
      where: { previousVersionId: principle.id },
    });
    expect(newVersion).not.toBeNull();
    expect(newVersion?.content).toBe(
      "Exit decisively when core thesis is disproven.",
    );
    expect(newVersion?.version).toBe(2);
    // AD-20: Provenance edge targets the NEW version id
    const linksOnNew = await getLinksFor("PRINCIPLE", newVersion!.id);
    expect(
      linksOnNew.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c3" &&
          l.relationType === "UPDATES",
      ),
    ).toBe(true);
    // Original id must NOT carry the UPDATES edge
    const linksOnOriginal = await getLinksFor("PRINCIPLE", principle.id);
    expect(
      linksOnOriginal.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c3" &&
          l.relationType === "UPDATES",
      ),
    ).toBe(false);
  });
});

describe("applyKnowledgeUpdate (SKILL)", () => {
  it("DEPRECATE marks skill (never deletes) with deprecatedAt + CONVERSATION DEPRECATES SKILL edge", async () => {
    const skill = await createSkill({
      name: "Buy on dip",
      market: "US_STOCKS",
      strategyType: "SHORT_TERM_SENTIMENT",
    });
    const res = await applyKnowledgeUpdate({
      targetType: "SKILL",
      targetId: skill.id,
      updateType: "DEPRECATE",
      proposedChange: "outdated",
      conversationId: "c1",
    });
    expect(res.ok).toBe(true);
    const after = await getSkill(skill.id);
    expect(after).not.toBeNull(); // node still exists (not deleted)
    expect(after?.deprecatedAt).toBeTruthy();
    const links = await getLinksFor("SKILL", skill.id);
    expect(
      links.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.relationType === "DEPRECATES",
      ),
    ).toBe(true);
  });

  it("CONFIRM with no confidenceScore succeeds (no empty-data update) and records a CONFIRMS edge", async () => {
    const skill = await createSkill({
      name: "Size down as conviction falls",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
    });
    const res = await applyKnowledgeUpdate({
      targetType: "SKILL",
      targetId: skill.id,
      updateType: "CONFIRM",
      proposedChange: "reaffirmed",
      conversationId: "c1",
      // no confidenceScore — nothing to mutate; must not throw
    });
    expect(res.ok).toBe(true);
    const links = await getLinksFor("SKILL", skill.id);
    expect(
      links.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.relationType === "CONFIRMS",
      ),
    ).toBe(true);
  });
});
