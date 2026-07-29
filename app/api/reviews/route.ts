import { upsertReview } from "@/lib/storage/reviews";
import { readJsonBody } from "@/lib/api/json";
import { ReviewInput } from "@/lib/types";
import { recomputePatterns } from "@/lib/patterns/engine";
import { createLink } from "@/lib/storage/knowledgeLinks";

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

  try {
    await createLink({
      sourceType: "REVIEW",
      sourceId: review.id,
      targetType: "ACTION",
      targetId: parsed.data.actionId,
      relationType: "DERIVED_FROM",
    });
  } catch (err) {
    console.error("[reviews POST] createLink failed:", err);
  }

  // Fire deterministic recompute synchronously so the cockpit is immediately
  // up-to-date. Wrap in try/catch so a recompute failure never 500s the review save.
  try {
    await recomputePatterns();
  } catch (err) {
    console.error("[reviews POST] recomputePatterns failed:", err);
  }

  return Response.json(review);
}
