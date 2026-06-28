import { createInsight, listInsights } from "@/lib/storage/insights";
import { readJsonBody } from "@/lib/api/json";
import { InsightInput } from "@/lib/types";

/** GET /api/insights?status=&source=&tag= */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  return Response.json(
    await listInsights({
      status: searchParams.get("status") ?? undefined,
      source: searchParams.get("source") ?? undefined,
      tag: searchParams.get("tag") ?? undefined,
    }),
  );
}

/** POST /api/insights — create an insight (e.g. source=MANUAL or from distillation). */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = InsightInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  return Response.json(await createInsight(parsed.data));
}
