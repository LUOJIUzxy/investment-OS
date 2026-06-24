import { getAction, updateAction } from "@/lib/storage/actions";
import { readJsonBody } from "@/lib/api/json";

export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const action = await getAction(id);
  if (!action) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(action);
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
  const action = await updateAction(id, body.data as Record<string, unknown>);
  return Response.json(action);
}
