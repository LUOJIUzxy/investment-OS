import {
  getConversation,
  updateConversation,
  deleteConversation,
} from "@/lib/storage/conversations";
import { readJsonBody } from "@/lib/api/json";
import {
  deleteConfirmationPhrase,
  matchesDeleteConfirmation,
} from "@/lib/conversations/confirmDelete";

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

/**
 * DELETE /api/conversations/[id]  { confirm: "<start of the title>" }
 * Irreversible, so it is refused (409, with the phrase to type) unless the
 * body repeats the conversation's confirmation phrase — see confirmDelete.ts.
 */
export async function DELETE(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const convo = await getConversation(id);
  if (!convo) return Response.json({ error: "Not found" }, { status: 404 });
  const body = await readJsonBody(req);
  const confirm = body.ok
    ? (body.data as { confirm?: unknown } | null)?.confirm
    : undefined;
  if (!matchesDeleteConfirmation(confirm, convo.title)) {
    return Response.json(
      {
        error: "confirmation_required",
        phrase: deleteConfirmationPhrase(convo.title),
      },
      { status: 409 },
    );
  }
  try {
    await deleteConversation(id);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: "Not found" }, { status: 404 });
  }
}
