import { prisma } from "./prisma";
import type { InsightInputT } from "@/lib/types";
import { deleteLinksFor } from "./knowledgeLinks";

const include = { tags: true } as const;

function tagConnect(tags?: string[]) {
  return (tags ?? []).map((name) => ({ where: { name }, create: { name } }));
}

export async function createInsight(input: InsightInputT) {
  const { tags, ...scalar } = input;
  const row = await prisma.investmentInsight.create({
    data: {
      ...scalar,
      tags: { connectOrCreate: tagConnect(tags) },
    },
    include,
  });
  return row;
}

export function getInsight(id: string) {
  return prisma.investmentInsight.findUnique({ where: { id }, include });
}

export interface InsightFilter {
  status?: string;
  source?: string;
  tag?: string;
}

export function listInsights(filter: InsightFilter = {}) {
  return prisma.investmentInsight.findMany({
    where: {
      status: filter.status,
      source: filter.source,
      ...(filter.tag ? { tags: { some: { name: filter.tag } } } : {}),
    },
    include,
    orderBy: { updatedAt: "desc" },
  });
}

export async function updateInsight(id: string, input: Partial<InsightInputT>) {
  const { tags, ...scalar } = input;
  const row = await prisma.investmentInsight.update({
    where: { id },
    data: {
      ...scalar,
      ...(tags !== undefined
        ? { tags: { set: [], connectOrCreate: tagConnect(tags) } }
        : {}),
    },
    include,
  });
  return row;
}

export async function deleteInsight(id: string) {
  await deleteLinksFor("INSIGHT", id);
  return prisma.investmentInsight.delete({ where: { id } });
}
