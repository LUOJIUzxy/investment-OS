import { getMistakePattern } from "@/lib/storage/patterns";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const pattern = await getMistakePattern(id);
  if (!pattern) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(pattern);
}
