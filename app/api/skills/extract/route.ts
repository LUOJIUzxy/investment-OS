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
  const review = await getReviewByAction(actionId);
  const draft = await getProvider().extractSkill(action, review);
  return Response.json(draft);
}
