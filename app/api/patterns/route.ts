import { prisma } from "@/lib/storage/prisma";
import { recomputePatterns } from "@/lib/patterns/engine";

/**
 * Patterns ranked by occurrenceCount desc, then cumulativeImpact desc.
 * relatedActions include the asset (name/ticker) so the UI can render
 * meaningful labels instead of raw action IDs.
 */
function rankedPatterns() {
  return prisma.mistakePattern.findMany({
    orderBy: [{ occurrenceCount: "desc" }, { cumulativeImpact: "desc" }],
    include: {
      relatedActions: {
        select: { id: true, asset: { select: { name: true, ticker: true } } },
      },
    },
  });
}

/** GET /api/patterns — the ranked pattern list. */
export async function GET(_req: Request) {
  return Response.json(await rankedPatterns());
}

/**
 * POST /api/patterns
 * Triggers recomputePatterns({ withAi: true }) and returns the refreshed
 * ranked list.
 */
export async function POST(_req: Request) {
  try {
    await recomputePatterns({ withAi: true });
    return Response.json(await rankedPatterns());
  } catch (err) {
    console.error("[patterns] recomputePatterns failed:", err);
    return Response.json({ error: "Recompute failed" }, { status: 500 });
  }
}
