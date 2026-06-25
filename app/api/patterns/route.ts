import { prisma } from "@/lib/storage/prisma";
import { recomputePatterns } from "@/lib/patterns/engine";

/**
 * GET /api/patterns
 * Returns all MistakePattern rows ranked by occurrenceCount desc,
 * then cumulativeImpact desc. Includes relatedActions.
 */
export async function GET(_req: Request) {
  const patterns = await prisma.mistakePattern.findMany({
    orderBy: [{ occurrenceCount: "desc" }, { cumulativeImpact: "desc" }],
    include: {
      relatedActions: { select: { id: true, assetId: true } },
    },
  });
  return Response.json(patterns);
}

/**
 * POST /api/patterns
 * Triggers recomputePatterns({ withAi: true }) and returns the refreshed
 * ranked list.
 */
export async function POST(_req: Request) {
  try {
    await recomputePatterns({ withAi: true });

    const patterns = await prisma.mistakePattern.findMany({
      orderBy: [{ occurrenceCount: "desc" }, { cumulativeImpact: "desc" }],
      include: {
        relatedActions: { select: { id: true, assetId: true } },
      },
    });
    return Response.json(patterns);
  } catch (err) {
    console.error("[patterns] recomputePatterns failed:", err);
    return Response.json({ error: "Recompute failed" }, { status: 500 });
  }
}
