import { prisma } from "./prisma";
import { stringifyIds } from "./json";
import type { InsightInputT } from "@/lib/types";
import { deleteLinksFor, insightLinkInputs, syncLinks } from "./knowledgeLinks";

const include = { tags: true } as const;

function tagConnect(tags?: string[]) {
  return (tags ?? []).map((name) => ({ where: { name }, create: { name } }));
}

const RELATION_FIELDS = [
  "relatedActionIds",
  "relatedReviewIds",
  "relatedJournalIds",
  "relatedSkillIds",
  "relatedInsightIds",
  "relatedConversationIds",
] as const;

/**
 * Serialize only the relation-id arrays into their JSON-string columns. Scalar
 * fields (title/content/source/status/confidence) keep their types via spread
 * in the callers, so Prisma's required-field typing is preserved.
 */
function serializeRelations(
  input: Partial<InsightInputT>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of RELATION_FIELDS) {
    const value = input[field];
    if (value !== undefined) out[field] = stringifyIds(value);
  }
  return out;
}

export async function createInsight(input: InsightInputT) {
  const {
    tags,
    relatedActionIds: _a,
    relatedReviewIds: _r,
    relatedJournalIds: _j,
    relatedSkillIds: _s,
    relatedInsightIds: _i,
    relatedConversationIds: _c,
    ...scalar
  } = input;
  const row = await prisma.investmentInsight.create({
    data: {
      ...scalar,
      ...serializeRelations(input),
      tags: { connectOrCreate: tagConnect(tags) },
    },
    include,
  });
  // Dual-write: sync KnowledgeLink edges at create time (AD-17).
  // Legacy arrays keep being written above (deprecated back-compat).
  await syncLinks(insightLinkInputs(row.id, input));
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
  const {
    tags,
    relatedActionIds: _a,
    relatedReviewIds: _r,
    relatedJournalIds: _j,
    relatedSkillIds: _s,
    relatedInsightIds: _i,
    relatedConversationIds: _c,
    ...scalar
  } = input;
  const row = await prisma.investmentInsight.update({
    where: { id },
    data: {
      ...scalar,
      ...serializeRelations(input),
      ...(tags !== undefined
        ? { tags: { set: [], connectOrCreate: tagConnect(tags) } }
        : {}),
    },
    include,
  });
  // Dual-write: sync edges for any relation arrays present in this update (AD-17).
  // KNOWN LIMITATION (Phase 3): this is ADDITIVE — it creates edges for the ids
  // now present but does NOT prune edges for ids removed from an array (e.g.
  // dropping a skill from relatedSkillIds leaves its RELATED_TO edge). Edge
  // removal/revision is deferred to Phase 3 per AD-16(d).
  await syncLinks(insightLinkInputs(id, input));
  return row;
}

export async function deleteInsight(id: string) {
  await deleteLinksFor("INSIGHT", id);
  return prisma.investmentInsight.delete({ where: { id } });
}
