import {
  getInsight,
  reviseInsight,
  updateInsightMeta,
  deleteInsight,
  getInsightSuccessors,
} from "@/lib/storage/insights";
import { readJsonBody } from "@/lib/api/json";
import { InsightInput, INSIGHT_STATUSES } from "@/lib/types";
import { Prisma } from "@prisma/client";
import { z } from "zod";

const InsightMetaPatch = z
  .object({
    confidenceScore: z.number().int().min(0).max(100),
    confidenceReason: z.string(),
    status: z.enum(INSIGHT_STATUSES),
    deprecatedReason: z.string(),
  })
  .partial();

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const [insight, nextVersions] = await Promise.all([
    getInsight(id),
    getInsightSuccessors(id),
  ]);
  if (!insight) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ ...insight, nextVersions });
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = InsightInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  try {
    const insight = await reviseInsight(id, parsed.data);
    return Response.json(insight);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Revise failed";
    if (e instanceof Error && e.message.toLowerCase().includes("not found")) {
      return Response.json({ error: msg }, { status: 404 });
    }
    return Response.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = InsightMetaPatch.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  try {
    return Response.json(await updateInsightMeta(id, parsed.data));
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2025"
    ) {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    return Response.json({ error: "Update failed" }, { status: 400 });
  }
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  try {
    await deleteInsight(id);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
}
