import {
  createConversation,
  listConversations,
} from "@/lib/storage/conversations";
import { readJsonBody } from "@/lib/api/json";
import { ConversationInput } from "@/lib/types";

/** GET /api/conversations — most-recently-active first. */
export async function GET(_req: Request) {
  return Response.json(await listConversations());
}

/** POST /api/conversations — create a thread. */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = ConversationInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  return Response.json(await createConversation(parsed.data));
}
