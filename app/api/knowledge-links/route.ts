import { createLink, getRelatedKnowledge } from "@/lib/storage/knowledgeLinks";
import { readJsonBody } from "@/lib/api/json";
import { KnowledgeLinkInput } from "@/lib/types";

/** GET /api/knowledge-links?type=&id= — 1-hop related nodes for a node. */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type");
  const id = searchParams.get("id");
  if (!type || !id) {
    return Response.json(
      { error: "type and id are required" },
      { status: 400 },
    );
  }
  return Response.json(await getRelatedKnowledge(type, id));
}

/** POST /api/knowledge-links — create an edge (allow-list enforced in createLink). */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = KnowledgeLinkInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  try {
    return Response.json(await createLink(parsed.data));
  } catch (err) {
    // Illegal triple / self-link from createLink → 400 (caller error, not 500).
    return Response.json(
      { error: err instanceof Error ? err.message : "invalid link" },
      { status: 400 },
    );
  }
}
