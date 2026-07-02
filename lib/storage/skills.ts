import { prisma } from "./prisma";
import type { SkillDraftT } from "@/lib/types";
import { createLink, getLinksFor } from "./knowledgeLinks";

type SkillData = SkillDraftT & { evolutionNotes?: string };

// AD-22: relatedCaseIds is no longer an entity field or a DB column — skill
// relationships (SKILL RELATED_TO ACTION) are created via createLink by the
// route after the skill exists. Skill persistence is scalars only.
function toData(d: SkillData) {
  return { ...d };
}

export function createSkill(d: SkillData) {
  return prisma.investmentSkill.create({
    data: toData(d),
    include: { tags: true },
  });
}

export function getSkill(id: string) {
  return prisma.investmentSkill.findUnique({
    where: { id },
    include: { tags: true },
  });
}

export function listSkills() {
  return prisma.investmentSkill.findMany({
    include: { tags: true },
    orderBy: { updatedAt: "desc" },
  });
}

export function updateSkillMeta(
  id: string,
  data: {
    confidenceScore?: number;
    deprecatedAt?: Date;
    deprecatedReason?: string;
  },
) {
  return prisma.investmentSkill.update({ where: { id }, data });
}

export async function reviseSkill(prevId: string, d: SkillData) {
  const prev = await prisma.investmentSkill.findUnique({
    where: { id: prevId },
  });
  if (!prev) {
    throw new Error(`Cannot revise: skill ${prevId} not found`);
  }
  const newSkill = await prisma.investmentSkill.create({
    data: {
      ...toData(d),
      version: prev.version + 1,
      previousVersionId: prevId,
    },
    include: { tags: true },
  });

  // Re-create SKILL RELATED_TO ACTION edges from the prior version's edges
  // (AD-22: relatedCaseIds is no longer an entity field).
  const prevLinks = await getLinksFor("SKILL", prevId);
  const caseLinks = prevLinks.filter(
    (l) =>
      l.sourceType === "SKILL" &&
      l.sourceId === prevId &&
      l.targetType === "ACTION" &&
      l.relationType === "RELATED_TO",
  );
  for (const link of caseLinks) {
    await createLink({
      sourceType: "SKILL",
      sourceId: newSkill.id,
      targetType: "ACTION",
      targetId: link.targetId,
      relationType: "RELATED_TO",
    });
  }

  return newSkill;
}
