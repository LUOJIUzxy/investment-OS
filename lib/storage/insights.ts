import { prisma } from "./prisma";
import type { InsightInputT } from "@/lib/types";
import { deleteLinksFor } from "./knowledgeLinks";
import { carryForwardEdges } from "./versioning";
import { syncEmbedding } from "./embeddingSync";
import { deleteEmbedding } from "./nodeEmbeddings";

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
  await syncEmbedding("INSIGHT", row.id, `${row.title}\n${row.content}`).catch(
    () => {},
  );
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

export async function listInsights(filter: InsightFilter = {}) {
  const superseded = await prisma.investmentInsight.findMany({
    where: { previousVersionId: { not: null } },
    select: { previousVersionId: true },
  });
  const supersededIds = superseded
    .map((r) => r.previousVersionId!)
    .filter(Boolean);
  return prisma.investmentInsight.findMany({
    where: {
      id: { notIn: supersededIds },
      status: filter.status,
      source: filter.source,
      ...(filter.tag ? { tags: { some: { name: filter.tag } } } : {}),
    },
    include,
    orderBy: { updatedAt: "desc" },
  });
}

export async function reviseInsight(prevId: string, input: InsightInputT) {
  const prev = await prisma.investmentInsight.findUnique({
    where: { id: prevId },
  });
  if (!prev) throw new Error(`Cannot revise: insight ${prevId} not found`);
  const { tags, ...scalar } = input;
  const row = await prisma.investmentInsight.create({
    data: {
      ...scalar,
      version: prev.version + 1,
      previousVersionId: prevId,
      ...(tags !== undefined
        ? { tags: { connectOrCreate: tagConnect(tags) } }
        : {}),
    },
    include,
  });
  await carryForwardEdges("INSIGHT", prevId, row.id);
  await syncEmbedding("INSIGHT", row.id, `${row.title}\n${row.content}`).catch(
    () => {},
  );
  await deleteEmbedding("INSIGHT", prevId).catch(() => {});
  return row;
}

export async function updateInsightMeta(
  id: string,
  data: {
    confidenceScore?: number;
    confidenceReason?: string;
    status?: string;
    deprecatedAt?: Date;
    deprecatedReason?: string;
  },
) {
  const row = await prisma.investmentInsight.update({
    where: { id },
    data,
    include,
  });
  if (data.deprecatedAt || data.status === "DEPRECATED") {
    await deleteEmbedding("INSIGHT", id).catch(() => {});
  }
  return row;
}

export async function deleteInsight(id: string) {
  await deleteLinksFor("INSIGHT", id);
  return prisma.investmentInsight.delete({ where: { id } });
}

/** AD-23: immediate successors of an insight (those whose previousVersionId === id). */
export async function getInsightSuccessors(id: string) {
  return prisma.investmentInsight.findMany({
    where: { previousVersionId: id },
    select: { id: true, version: true, title: true },
    orderBy: { version: "asc" },
  });
}
