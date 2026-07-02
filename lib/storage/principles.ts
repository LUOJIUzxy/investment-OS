import { prisma } from "./prisma";
import type { PrincipleInputT } from "@/lib/types";
import { filterCurrent, carryForwardEdges } from "./versioning";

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

export async function listPrinciples(filter: PrincipleFilter = {}) {
  const rows = await prisma.investmentPrinciple.findMany({
    where: { status: filter.status },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
  return filterCurrent(rows);
}

export async function revisePrinciple(prevId: string, input: PrincipleInputT) {
  const prev = await prisma.investmentPrinciple.findUnique({
    where: { id: prevId },
  });
  if (!prev) throw new Error(`Cannot revise: principle ${prevId} not found`);
  const row = await prisma.investmentPrinciple.create({
    data: {
      ...input,
      version: prev.version + 1,
      previousVersionId: prevId,
    },
  });
  await carryForwardEdges("PRINCIPLE", prevId, row.id);
  return row;
}

export async function updatePrincipleMeta(
  id: string,
  data: {
    confidenceScore?: number;
    confidenceReason?: string;
    status?: string;
    deprecatedAt?: Date;
    deprecatedReason?: string;
  },
) {
  return prisma.investmentPrinciple.update({ where: { id }, data });
}
