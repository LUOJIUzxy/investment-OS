import { prisma } from "./prisma";
import type { SkillDraftT } from "@/lib/types";
import { filterCurrent, carryForwardEdges } from "./versioning";
import { syncEmbedding } from "./embeddingSync";
import { deleteEmbedding } from "./nodeEmbeddings";

type SkillData = SkillDraftT & { evolutionNotes?: string };

// AD-22: relatedCaseIds is no longer an entity field or a DB column — skill
// relationships (SKILL RELATED_TO ACTION) are created via createLink by the
// route after the skill exists. Skill persistence is scalars only.
function toData(d: SkillData) {
  return { ...d };
}

export async function createSkill(d: SkillData) {
  const row = await prisma.investmentSkill.create({
    data: toData(d),
    include: { tags: true },
  });
  const text = [d.name, d.scenario, d.executionRule, d.triggerConditions]
    .filter(Boolean)
    .join("\n");
  await syncEmbedding("SKILL", row.id, text).catch(() => {});
  return row;
}

export function getSkill(id: string) {
  return prisma.investmentSkill.findUnique({
    where: { id },
    include: { tags: true },
  });
}

export async function listSkills() {
  const rows = await prisma.investmentSkill.findMany({
    include: { tags: true },
    orderBy: { updatedAt: "desc" },
  });
  return filterCurrent(rows);
}

export async function updateSkillMeta(
  id: string,
  data: {
    confidenceScore?: number;
    deprecatedAt?: Date;
    deprecatedReason?: string;
  },
) {
  const row = await prisma.investmentSkill.update({ where: { id }, data });
  if (data.deprecatedAt) {
    await deleteEmbedding("SKILL", id).catch(() => {});
  }
  return row;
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

  // AD-23: carry forward ALL incident KnowledgeLink edges (not just SKILL
  // RELATED_TO ACTION) onto the new version. Consistent with reviseInsight /
  // revisePrinciple.
  await carryForwardEdges("SKILL", prevId, newSkill.id);
  const text = [d.name, d.scenario, d.executionRule, d.triggerConditions]
    .filter(Boolean)
    .join("\n");
  await syncEmbedding("SKILL", newSkill.id, text).catch(() => {});
  await deleteEmbedding("SKILL", prevId).catch(() => {});

  return newSkill;
}

/** AD-23: immediate successors of a skill (those whose previousVersionId === id). */
export async function getSkillSuccessors(id: string) {
  return prisma.investmentSkill.findMany({
    where: { previousVersionId: id },
    select: { id: true, version: true, name: true },
    orderBy: { version: "asc" },
  });
}
