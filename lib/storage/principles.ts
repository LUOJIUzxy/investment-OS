import { prisma } from "./prisma";
import { stringifyIds } from "./json";
import type { PrincipleInputT } from "@/lib/types";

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

export function createPrinciple(input: PrincipleInputT) {
  const { relatedInsightIds: _i, relatedSkillIds: _s, ...scalar } = input;
  return prisma.investmentPrinciple.create({
    data: { ...scalar, ...serializeRelations(input) },
  });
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
