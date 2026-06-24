import { upsertReview } from "@/lib/storage/reviews";
import { ReviewInput } from "@/lib/types";

export async function POST(req: Request) {
  const body = await req.json();
  const parsed = ReviewInput.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const review = await upsertReview(parsed.data);
  return Response.json(review);
}
