import { getProvider } from "@/lib/ai";
import { readJsonBody } from "@/lib/api/json";
import type { ActionForAI } from "@/lib/ai/provider";
import type { ReviewInputT } from "@/lib/types";

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const raw = body.data;
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return Response.json(
      { error: "Body must be a JSON object" },
      { status: 400 },
    );
  }
  const { action, review } = raw as {
    action?: unknown;
    review?: unknown;
  };
  if (
    typeof action !== "object" ||
    action === null ||
    typeof review !== "object" ||
    review === null
  ) {
    return Response.json(
      { error: "Body must include 'action' and 'review' objects" },
      { status: 400 },
    );
  }
  const provider = await getProvider();
  const result = await provider.reviewAction(
    action as ActionForAI,
    review as ReviewInputT,
  );
  return Response.json(result);
}
