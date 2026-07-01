import { prisma } from "./prisma";
import { stringifyIds } from "./json";
import type { PrincipleInputT } from "@/lib/types";

// AD-22: legacy relation-column names kept for the backfill function in
// knowledgeLinks.ts (deleted in Task 4). No longer written by create/update.
const RELATION_FIELDS = ["relatedInsightIds", "relatedSkillIds"] as const;

/** Serialize relation-id arrays into their JSON-string columns (AD-9).
 * AD-22: No longer called from createPrinciple/updatePrinciple — kept for
 * backfill reference (Task 4 deletes it). */
export function serializeRelations(
  input: Record<string, unknown>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of RELATION_FIELDS) {
    const value = input[field];
    if (Array.isArray(value)) out[field] = stringifyIds(value as string[]);
  }
  return out;
}

export async function createPrinciple(input: PrincipleInputT) {
  const row = await prisma.investmentPrinciple.create({
    data: { ...input },
  });
  return row;
}

export function getPrinciple(id: string) {
  return prisma.investmentPrinciple.findUnique({ where: { id } });
}

export interface PrincipleFilter {
  status?: string;
}

export function listPrinciples(filter: PrincipleFilter = {}) {
  return prisma.investmentPrinciple.findMany({
    where: { status: filter.status },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
}

export async function updatePrinciple(
  id: string,
  input: Partial<PrincipleInputT>,
) {
  const row = await prisma.investmentPrinciple.update({
    where: { id },
    data: { ...input },
  });
  return row;
}
