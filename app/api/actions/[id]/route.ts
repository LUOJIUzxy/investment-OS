import { getAction, updateAction } from "@/lib/storage/actions";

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
  const body = await req.json();
  const action = await updateAction(id, body);
  return Response.json(action);
}
