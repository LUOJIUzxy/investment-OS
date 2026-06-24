import { upsertReview } from "@/lib/storage/reviews";
import { readJsonBody } from "@/lib/api/json";
import { ReviewInput } from "@/lib/types";

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = ReviewInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const review = await upsertReview(parsed.data);
  return Response.json(review);
}
