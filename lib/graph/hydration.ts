import { prisma } from "@/lib/storage/prisma";

export interface NodeHydration {
  label: string;
  statusText?: string;
  role?: string;
}

/**
 * Batched label/status hydration for graph nodes — one Prisma query per
 * nodeType, not one per node. Missing rows fall back to a truncated nodeId.
 * Same batched-by-type pattern as `labelsFor` in lib/storage/knowledgeLinks.
 */
export async function hydrateNodes(
  nodes: Array<{ nodeType: string; nodeId: string }>,
): Promise<Map<string, NodeHydration>> {
  const result = new Map<string, NodeHydration>();
  const byType = new Map<string, string[]>();
  for (const n of nodes) {
    byType.set(n.nodeType, [...(byType.get(n.nodeType) ?? []), n.nodeId]);
  }

  for (const [type, ids] of byType) {
    const where = { id: { in: ids } } as const;
    switch (type) {
      case "INSIGHT": {
        const rows = await prisma.investmentInsight.findMany({
          where,
          select: { id: true, title: true, confidenceScore: true },
        });
        for (const r of rows)
          result.set(`${type}:${r.id}`, {
            label: r.title,
            statusText:
              r.confidenceScore != null
                ? `Conf: ${r.confidenceScore}`
                : undefined,
          });
        break;
      }
      case "SKILL": {
        const rows = await prisma.investmentSkill.findMany({
          where,
          select: { id: true, name: true, version: true },
        });
        for (const r of rows)
          result.set(`${type}:${r.id}`, {
            label: r.name,
            statusText: `v${r.version}`,
          });
        break;
      }
      case "PRINCIPLE": {
        const rows = await prisma.investmentPrinciple.findMany({
          where,
          select: { id: true, title: true },
        });
        for (const r of rows) result.set(`${type}:${r.id}`, { label: r.title });
        break;
      }
      case "MISTAKE_PATTERN": {
        const rows = await prisma.mistakePattern.findMany({
          where,
          select: { id: true, name: true },
        });
        for (const r of rows)
          result.set(`${type}:${r.id}`, {
            label: r.name,
            role: "Behavior Pattern",
          });
        break;
      }
      case "CONVERSATION": {
        const rows = await prisma.conversation.findMany({
          where,
          select: { id: true, title: true },
        });
        for (const r of rows)
          result.set(`${type}:${r.id}`, {
            label: r.title ?? "Conversation",
          });
        break;
      }
      case "ACTION": {
        const rows = await prisma.investmentAction.findMany({
          where,
          select: {
            id: true,
            actionType: true,
            asset: { select: { name: true, ticker: true } },
          },
        });
        for (const r of rows)
          result.set(`${type}:${r.id}`, {
            label: r.asset.name,
            statusText: `${r.actionType} · ${r.asset.ticker ?? r.asset.name}`,
          });
        break;
      }
      case "REVIEW": {
        const rows = await prisma.investmentReview.findMany({
          where,
          select: { id: true, score: true },
        });
        for (const r of rows)
          result.set(`${type}:${r.id}`, {
            label: "Review",
            statusText: r.score != null ? `Score: ${r.score}` : undefined,
          });
        break;
      }
      default:
        break;
    }
    // Fallback for any missing ids
    for (const id of ids) {
      if (!result.has(`${type}:${id}`))
        result.set(`${type}:${id}`, { label: id.slice(0, 8) });
    }
  }
  return result;
}
