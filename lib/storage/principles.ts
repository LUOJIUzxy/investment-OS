import { prisma } from "./prisma";
import type { PrincipleInputT } from "@/lib/types";
import { carryForwardEdges } from "./versioning";
import { syncEmbedding } from "./embeddingSync";
import { deleteEmbedding } from "./nodeEmbeddings";

export async function createPrinciple(input: PrincipleInputT) {
  const row = await prisma.investmentPrinciple.create({
    data: { ...input },
  });
  await syncEmbedding(
    "PRINCIPLE",
    row.id,
    `${row.title}\n${row.content}`,
  ).catch(() => {});
  return row;
}

export function getPrinciple(id: string) {
  return prisma.investmentPrinciple.findUnique({ where: { id } });
}

export interface PrincipleFilter {
  status?: string;
}

export async function listPrinciples(filter: PrincipleFilter = {}) {
  const superseded = await prisma.investmentPrinciple.findMany({
    where: { previousVersionId: { not: null } },
    select: { previousVersionId: true },
  });
  const supersededIds = superseded
    .map((r) => r.previousVersionId!)
    .filter(Boolean);
  return prisma.investmentPrinciple.findMany({
    where: {
      id: { notIn: supersededIds },
      status: filter.status,
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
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
  await syncEmbedding(
    "PRINCIPLE",
    row.id,
    `${row.title}\n${row.content}`,
  ).catch(() => {});
  await deleteEmbedding("PRINCIPLE", prevId).catch(() => {});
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
  const row = await prisma.investmentPrinciple.update({ where: { id }, data });
  if (data.deprecatedAt || data.status === "DEPRECATED") {
    await deleteEmbedding("PRINCIPLE", id).catch(() => {});
  }
  return row;
}

/** AD-23: immediate successors of a principle (those whose previousVersionId === id). */
export async function getPrincipleSuccessors(id: string) {
  return prisma.investmentPrinciple.findMany({
    where: { previousVersionId: id },
    select: { id: true, version: true, title: true },
    orderBy: { version: "asc" },
  });
}
