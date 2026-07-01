import { prisma } from "./prisma";
import { stringifyIds } from "./json";
import type { SkillDraftT } from "@/lib/types";

type SkillData = SkillDraftT & { evolutionNotes?: string };

function toData(d: SkillData) {
  const { relatedCaseIds, ...rest } = d;
  return { ...rest, relatedCaseIds: stringifyIds(relatedCaseIds ?? []) };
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
  return prisma.investmentSkill.create({
    data: {
      ...toData(d),
      version: prev.version + 1,
      previousVersionId: prevId,
    },
    include: { tags: true },
  });
}
