import { getAction } from "@/lib/storage/actions";
import { getReviewByAction } from "@/lib/storage/reviews";
import { getProvider } from "@/lib/ai";
import { readJsonBody } from "@/lib/api/json";

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { actionId } = body.data as { actionId?: string };
  if (!actionId) {
    return Response.json({ error: "actionId is required" }, { status: 400 });
  }
  const action = await getAction(actionId);
  if (!action)
    return Response.json({ error: "Action not found" }, { status: 404 });
  const rawReview = await getReviewByAction(actionId);
  // Coerce Prisma nullable fields (null) to undefined to match ReviewInputT
  const review = rawReview
    ? (Object.fromEntries(
        Object.entries(rawReview).map(([k, v]) => [k, v ?? undefined]),
      ) as import("@/lib/types").ReviewInputT)
    : null;
  const provider = await getProvider();
  const draft = await provider.extractSkill(action, review);
  return Response.json(draft);
}
