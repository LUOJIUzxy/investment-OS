import { prisma } from "./prisma";
import { stringifyIds } from "./json";
import type { PrincipleInputT } from "@/lib/types";
import { principleLinkInputs, syncLinks } from "./knowledgeLinks";

const RELATION_FIELDS = ["relatedInsightIds", "relatedSkillIds"] as const;

/** Serialize relation-id arrays into their JSON-string columns (AD-9). Scalars
 * (title/content/status/confidence*) keep their types via the caller's spread. */
function serializeRelations(
  input: Partial<PrincipleInputT>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of RELATION_FIELDS) {
    const value = input[field];
    if (value !== undefined) out[field] = stringifyIds(value);
  }
  return out;
}

export async function createPrinciple(input: PrincipleInputT) {
  const { relatedInsightIds: _i, relatedSkillIds: _s, ...scalar } = input;
  const row = await prisma.investmentPrinciple.create({
    data: { ...scalar, ...serializeRelations(input) },
  });
  // Dual-write: sync KnowledgeLink edges at create time (AD-17).
  // Legacy arrays keep being written above (deprecated back-compat).
  await syncLinks(principleLinkInputs(row.id, input));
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
  const { relatedInsightIds: _i, relatedSkillIds: _s, ...scalar } = input;
  const row = await prisma.investmentPrinciple.update({
    where: { id },
    data: { ...scalar, ...serializeRelations(input) },
  });
  await syncLinks(principleLinkInputs(id, input)); // AD-17 dual-write (additive)
  return row;
}
