import { listActions, createAction } from "@/lib/storage/actions";
import { readJsonBody } from "@/lib/api/json";
import { ActionInput } from "@/lib/types";
import { createLink } from "@/lib/storage/knowledgeLinks";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const market = searchParams.get("market") ?? undefined;
  const strategyType = searchParams.get("strategyType") ?? undefined;
  const q = searchParams.get("q") ?? undefined;
  const reviewedParam = searchParams.get("reviewed");
  const reviewed =
    reviewedParam === "true"
      ? true
      : reviewedParam === "false"
        ? false
        : undefined;

  const actions = await listActions({ market, strategyType, q, reviewed });
  return Response.json(actions);
}

export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const raw = body.data as Record<string, unknown>;
  const parsed = ActionInput.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const action = await createAction(parsed.data);

  const insightId =
    typeof raw.insightId === "string" && raw.insightId ? raw.insightId : null;
  if (insightId) {
    try {
      await createLink({
        sourceType: "INSIGHT",
        sourceId: insightId,
        targetType: "ACTION",
        targetId: action.id,
        relationType: "PRODUCED",
      });
    } catch (err) {
      console.error("[actions POST] createLink failed:", err);
    }
  }

  return Response.json(action);
}
