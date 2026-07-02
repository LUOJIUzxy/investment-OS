import { prisma } from "./prisma";
import type { PrincipleInputT } from "@/lib/types";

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
