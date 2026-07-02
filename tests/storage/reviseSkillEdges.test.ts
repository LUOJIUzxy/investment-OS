import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createSkill, reviseSkill, listSkills } from "@/lib/storage/skills";
import { createLink, getLinksFor } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentSkill.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

// AD-22: relatedCaseIds is no longer an entity field — the skill's case edges
// live in KnowledgeLink and must be carried forward on a version bump, or every
// skill revision silently drops its provenance cases.
describe("reviseSkill carries case edges forward", () => {
  it("re-creates SKILL RELATED_TO ACTION edges on the new version", async () => {
    const s = await createSkill({
      name: "Wait for confirmation",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
    });
    // the POST /api/skills flow would have created these; simulate via createLink
    await createLink({
      sourceType: "SKILL",
      sourceId: s.id,
      targetType: "ACTION",
      targetId: "act-1",
      relationType: "RELATED_TO",
    });
    await createLink({
      sourceType: "SKILL",
      sourceId: s.id,
      targetType: "ACTION",
      targetId: "act-2",
      relationType: "RELATED_TO",
    });

    const v2 = await reviseSkill(s.id, {
      name: "Wait for confirmation (refined)",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
    });

    const cases = (await getLinksFor("SKILL", v2.id)).filter(
      (l) =>
        l.sourceType === "SKILL" &&
        l.sourceId === v2.id &&
        l.targetType === "ACTION",
    );
    expect(cases.map((l) => l.targetId).sort()).toEqual(["act-1", "act-2"]);
    expect(cases.every((l) => l.relationType === "RELATED_TO")).toBe(true);
  });

  it("a skill with no case edges revises cleanly (no crash, none carried)", async () => {
    const s = await createSkill({
      name: "Plain skill",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
    });
    const v2 = await reviseSkill(s.id, {
      name: "Plain skill v2",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
    });
    const actionLinks = (await getLinksFor("SKILL", v2.id)).filter(
      (l) => l.targetType === "ACTION",
    );
    expect(actionLinks).toHaveLength(0);
  });

  // AD-23: reviseSkill now uses carryForwardEdges which carries ALL incident edges,
  // not just SKILL RELATED_TO ACTION. This test proves generalization by asserting
  // that a SKILL IMPLEMENTS PRINCIPLE edge (a legal semantic edge per LEGAL_EDGES)
  // is also carried forward.
  // Note: createLink does not validate endpoints, so a fake principle id is used.
  it("carries forward a non-ACTION edge (SKILL IMPLEMENTS PRINCIPLE)", async () => {
    const s = await createSkill({
      name: "Buy on earnings dip",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
    });
    await createLink({
      sourceType: "SKILL",
      sourceId: s.id,
      targetType: "PRINCIPLE",
      targetId: "principle-fake-1",
      relationType: "IMPLEMENTS",
    });

    const v2 = await reviseSkill(s.id, {
      name: "Buy on earnings dip (refined)",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
    });

    const principleLinks = (await getLinksFor("SKILL", v2.id)).filter(
      (l) =>
        l.sourceType === "SKILL" &&
        l.sourceId === v2.id &&
        l.targetType === "PRINCIPLE" &&
        l.relationType === "IMPLEMENTS",
    );
    expect(principleLinks).toHaveLength(1);
    expect(principleLinks[0].targetId).toBe("principle-fake-1");
  });
});

// AD-23: listSkills returns current versions only — consistent with
// reviseInsight / revisePrinciple behaviour.
describe("listSkills returns current versions only", () => {
  it("excludes the superseded version and includes the new version after a revise", async () => {
    const s1 = await createSkill({
      name: "Skill to revise",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
    });
    const s2 = await reviseSkill(s1.id, {
      name: "Skill to revise (updated)",
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
    });

    const listed = await listSkills();
    const ids = listed.map((s) => s.id);
    expect(ids).toContain(s2.id);
    expect(ids).not.toContain(s1.id);
  });
});
