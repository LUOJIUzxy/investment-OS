import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createSkill, reviseSkill } from "@/lib/storage/skills";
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
});
