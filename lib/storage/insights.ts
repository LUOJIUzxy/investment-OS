import { prisma } from "./prisma";
import { stringifyIds } from "./json";
import type { InsightInputT } from "@/lib/types";
import { deleteLinksFor } from "./knowledgeLinks";

const include = { tags: true } as const;

function tagConnect(tags?: string[]) {
  return (tags ?? []).map((name) => ({ where: { name }, create: { name } }));
}

// AD-22: legacy relation-column names kept for the backfill function in
// knowledgeLinks.ts (deleted in Task 4). No longer written by create/update.
const RELATION_FIELDS = [
  "relatedActionIds",
  "relatedReviewIds",
  "relatedJournalIds",
  "relatedSkillIds",
  "relatedInsightIds",
  "relatedConversationIds",
] as const;

/**
 * Serialize relation-id arrays into JSON-string columns.
 * AD-22: No longer called from createInsight/updateInsight — kept for
 * backfill reference (Task 4 deletes it).
 */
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
