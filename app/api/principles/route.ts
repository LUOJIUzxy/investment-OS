import { createPrinciple, listPrinciples } from "@/lib/storage/principles";
import { readJsonBody } from "@/lib/api/json";
import { PrincipleInput } from "@/lib/types";

/** GET /api/principles?status= */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  // `|| undefined` (not `?? undefined`): a blank `?status=` is "no filter",
  // not a filter for the empty-string status (which would match nothing).
  return Response.json(
    await listPrinciples({ status: searchParams.get("status") || undefined }),
  );
}

/** POST /api/principles — create a principle (headless; seed/distillation feed it). */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = PrincipleInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  return Response.json(await createPrinciple(parsed.data));
}
