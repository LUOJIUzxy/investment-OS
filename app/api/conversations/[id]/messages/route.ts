import {
  getConversation,
  appendMessage,
  listConversations,
  listMessages,
} from "@/lib/storage/conversations";
import { readJsonBody } from "@/lib/api/json";
import { chatReply } from "@/lib/ai/chat";
import { retrieveRelevantMemory } from "@/lib/memory";

/**
 * POST /api/conversations/[id]/messages
 * Sends a user message and returns the coach's assistant reply.
 * AD-5: free-form chat REQUIRES ANTHROPIC_API_KEY. When unset, returns
 * HTTP 503 { error: "api_key_required" } and persists nothing — chat is never
 * routed through the deterministic fallback.
 */
export async function POST(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const raw = body.data as { content?: unknown };
  if (
    typeof raw !== "object" ||
    raw === null ||
    typeof raw.content !== "string" ||
    !raw.content.trim()
  ) {
    return Response.json(
      { error: "content (string) is required" },
      { status: 400 },
    );
  }

  // AD-5: refuse without a key, before persisting anything.
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "api_key_required" }, { status: 503 });
  }

  const convo = await getConversation(id);
  if (!convo) return Response.json({ error: "Not found" }, { status: 404 });

  await appendMessage(id, { role: "USER", content: raw.content });
  const history = await listMessages(id);
  let memory;
  try {
    memory = await retrieveRelevantMemory({
      conversationId: id,
      latestUserMessage: raw.content,
    });
  } catch (err) {
    console.error(
      "[messages] memory retrieval failed (continuing without memory):",
      err,
    );
    memory = undefined; // chatReply falls back to EMPTY_MEMORY
  }
  let reply: string;
  try {
    // history rows carry their ids, so a search by the coach skips what it
    // can already see; conversationId labels matches from this conversation.
    const recentConversations = (await listConversations()).filter(
      (c) => c.id !== id,
    );
    reply = await chatReply(history, memory, {
      conversationId: id,
      recentConversations,
    });
  } catch (err) {
    console.error("[chat] reply failed:", err);
    return Response.json({ error: "chat_failed" }, { status: 502 });
  }
  const assistant = await appendMessage(id, {
    role: "ASSISTANT",
    content: reply,
  });
  return Response.json(assistant);
}

/** GET /api/conversations/[id]/messages — full history, oldest first. */
export async function GET(
  _req: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const { id } = await ctx.params;
  // 404 on an unknown conversation (consistent with the other by-id routes;
  // lets the UI distinguish "no messages" from "bad id").
  const convo = await getConversation(id);
  if (!convo) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json(await listMessages(id));
}
