import { getAction, updateAction } from "@/lib/storage/actions";
import { readJsonBody } from "@/lib/api/json";

// Scalar action columns a client is allowed to patch. Unknown keys are dropped
// so arbitrary input can never reach Prisma's update() and trigger a 500.
const PATCHABLE_ACTION_FIELDS = new Set([
  "market",
  "actionType",
  "strategyType",
  "time",
  "positionSize",
  "entryPrice",
  "targetPrice",
  "reason",
  "marketContext",
  "emotionalState",
  "expectedOutcome",
  "stopLoss",
  "takeProfit",
  "confidence",
  "notes",
]);

export async function GET(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const action = await getAction(id);
  if (!action) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(action);
}

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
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
  // Whitelist known fields; coerce `time` from an ISO string to a Date.
  const data: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!PATCHABLE_ACTION_FIELDS.has(key)) continue;
    data[key] =
      key === "time" && typeof value === "string" ? new Date(value) : value;
  }
  try {
    const action = await updateAction(id, data);
    return Response.json(action);
  } catch {
    return Response.json({ error: "Invalid update payload" }, { status: 400 });
  }
}
