import {
  getConversation,
  updateConversation,
  deleteConversation,
} from "@/lib/storage/conversations";
import { readJsonBody } from "@/lib/api/json";

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const convo = await getConversation(id);
  if (!convo) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(convo);
}

const PATCHABLE = new Set(["title", "summary"]);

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
  const data: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (PATCHABLE.has(k) && (typeof v === "string" || v === null)) data[k] = v;
  }
  try {
    return Response.json(await updateConversation(id, data));
  } catch {
    return Response.json({ error: "Update failed" }, { status: 400 });
  }
}

export async function DELETE(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  try {
    await deleteConversation(id);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
}
