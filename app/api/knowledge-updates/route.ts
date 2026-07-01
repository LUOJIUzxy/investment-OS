import { applyKnowledgeUpdate } from "@/lib/storage/knowledgeUpdates";
import { readJsonBody } from "@/lib/api/json";
import { KnowledgeUpdateInput } from "@/lib/types";

/** POST /api/knowledge-updates — apply an accepted update proposal in place (AD-18). */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok)
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  const parsed = KnowledgeUpdateInput.safeParse(body.data);
  if (!parsed.success)
    return Response.json({ error: parsed.error.message }, { status: 400 });
  const result = await applyKnowledgeUpdate(parsed.data);
  if (!result.ok)
    return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ ok: true });
}
