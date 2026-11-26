import { getConversation, listMessages } from "@/lib/storage/conversations";
import { readJsonBody } from "@/lib/api/json";
import { getProvider } from "@/lib/ai";
import { DISTILL_MESSAGE_WINDOW } from "@/lib/ai/provider";
import { graphAugmentedKnowledge } from "@/lib/memory";
import { verifyEvidence } from "@/lib/ai/verifyProposal";

/**
 * POST /api/distill  { conversationId }
 * Distills a conversation into reviewable candidates (AD-6: persists nothing).
 * Caps the transcript to DISTILL_MESSAGE_WINDOW (AD-10) and reports `truncated`.
 * Each insight and update comes back with a `verification`: whether the quote
 * the provider gave as evidence really appears in what the investor said.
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

    // limit 5 preserves the dedup/update-matching breadth the distill route had
    // under the prior findRelated* helpers (retrieveRelevantMemory keeps its default 3).
    const g = await graphAugmentedKnowledge({
      latestUserMessage: seedText,
      limit: 5,
    });

    const provider = await getProvider();
    const result = await provider.distillConversation(conversation, {
      relatedInsights: g.insights.map((i) => ({
        id: i.id,
        title: i.title,
        content: i.content,
      })),
      relatedPrinciples: g.principles.map((p) => ({
        id: p.id,
        title: p.title,
        content: p.content,
      })),
      relatedSkills: g.skills.map((s) => ({
        skill: {
          id: s.id,
          name: s.name,
          market: s.market,
          strategyType: s.strategyType,
        },
        score: 0,
      })),
      relatedPatterns: g.mistakePatterns.map((p) => ({
        id: p.id,
        key: p.key,
        name: p.name,
      })),
    });
    // Checked against the whole stored conversation, not the model's window.
    return Response.json({
      ...result,
      insights: result.insights.map((i) => ({
        ...i,
        verification: verifyEvidence(i.evidence, allMessages),
      })),
      updatesToExistingKnowledge: result.updatesToExistingKnowledge.map(
        (u) => ({
          ...u,
          verification: verifyEvidence(u.evidence, allMessages),
        }),
      ),
      truncated,
    });
  } catch (err) {
    console.error("[distill] failed:", err);
    return Response.json({ error: "Distillation failed" }, { status: 500 });
  }
}
