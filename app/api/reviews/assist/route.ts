import { getProvider } from "@/lib/ai";
import { readJsonBody } from "@/lib/api/json";
import type { ActionForAI } from "@/lib/ai/provider";
import type { ReviewInputT } from "@/lib/types";

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { action, review } = body.data as {
    action: ActionForAI;
    review: ReviewInputT;
  };
  const result = await getProvider().reviewAction(action, review);
  return Response.json(result);
}
