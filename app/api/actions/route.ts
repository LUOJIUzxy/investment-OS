import { listActions, createAction } from "@/lib/storage/actions";
import { ActionInput } from "@/lib/types";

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
  const body = await req.json();
  const parsed = ActionInput.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const action = await createAction(parsed.data);
  return Response.json(action);
}
