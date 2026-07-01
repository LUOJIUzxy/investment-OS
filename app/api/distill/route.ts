import { getConversation, listMessages } from "@/lib/storage/conversations";
import { readJsonBody } from "@/lib/api/json";
import { getProvider } from "@/lib/ai";
import { DISTILL_MESSAGE_WINDOW } from "@/lib/ai/provider";
import { findRelatedInsights, findRelatedPrinciples } from "@/lib/search";

/**
 * POST /api/distill  { conversationId }
 * Distills a conversation into reviewable candidates (AD-6: persists nothing).
 * Caps the transcript to DISTILL_MESSAGE_WINDOW (AD-10) and reports `truncated`.
 */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const raw = body.data as { conversationId?: unknown };
  if (
    typeof raw !== "object" ||
    raw === null ||
    typeof raw.conversationId !== "string"
  ) {
    return Response.json(
      { error: "conversationId (string) is required" },
      { status: 400 },
    );
  }

  const convo = await getConversation(raw.conversationId);
  if (!convo) return Response.json({ error: "Not found" }, { status: 404 });

  try {
    const allMessages = await listMessages(raw.conversationId);
    const truncated = allMessages.length > DISTILL_MESSAGE_WINDOW;
    const windowMessages = truncated
      ? allMessages.slice(-DISTILL_MESSAGE_WINDOW)
      : allMessages;

    const conversation = {
      id: convo.id,
      title: convo.title,
      messages: windowMessages.map((m) => ({
        role: m.role,
        content: m.content,
      })),
    };
    const seedText = windowMessages
      .filter((m) => m.role === "USER")
      .map((m) => m.content)
      .join(" ")
      .slice(0, 500);
    const [relatedInsights, relatedPrinciples] = await Promise.all([
      findRelatedInsights({ q: seedText }),
      findRelatedPrinciples({ q: seedText }),
    ]);

    const result = await getProvider().distillConversation(conversation, {
      relatedInsights,
      relatedPrinciples,
    });
    return Response.json({ ...result, truncated });
  } catch (err) {
    console.error("[distill] failed:", err);
    return Response.json({ error: "Distillation failed" }, { status: 500 });
  }
}
