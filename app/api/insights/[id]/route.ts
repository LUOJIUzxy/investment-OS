import {
  getInsight,
  updateInsight,
  deleteInsight,
} from "@/lib/storage/insights";
import { readJsonBody } from "@/lib/api/json";
import { InsightInput } from "@/lib/types";

const InsightPatch = InsightInput.partial();

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const insight = await getInsight(id);
  if (!insight) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(insight);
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
  const parsed = InsightPatch.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  try {
    return Response.json(await updateInsight(id, parsed.data));
  } catch {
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
