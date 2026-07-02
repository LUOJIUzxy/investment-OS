import { getPrinciple } from "@/lib/storage/principles";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const principle = await getPrinciple(id);
  if (!principle) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(principle);
}
