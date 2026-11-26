import { createInsight, listInsights } from "@/lib/storage/insights";
import { createLink } from "@/lib/storage/knowledgeLinks";
import { readJsonBody } from "@/lib/api/json";
import { InsightInput } from "@/lib/types";
import { listMessages } from "@/lib/storage/conversations";
import { reasonWithEvidence, verifyEvidence } from "@/lib/ai/verifyProposal";

/** GET /api/insights?status=&source=&tag= */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  return Response.json(
    await listInsights({
      status: searchParams.get("status") ?? undefined,
      source: searchParams.get("source") ?? undefined,
      tag: searchParams.get("tag") ?? undefined,
    }),
  );
}

/** POST /api/insights — create an insight (e.g. source=MANUAL or from distillation).
 * Accepts optional `conversationId` in the body (not an entity field); if present,
 * creates a CONVERSATION→INSIGHT PRODUCED edge via createLink (AD-22).
 *
 * An insight that claims a conversation as its source must come with
 * `evidence` — a quote the investor wrote in that conversation. It is verified
 * here before anything is saved (422 otherwise) and kept on the edge. Insights
 * created by hand (no conversationId) are not gated. */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const raw = body.data as Record<string, unknown>;
  const parsed = InsightInput.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  const conversationId =
    typeof raw.conversationId === "string" ? raw.conversationId : undefined;
  const evidence = typeof raw.evidence === "string" ? raw.evidence : undefined;
  if (conversationId) {
    const verification = verifyEvidence(
      evidence,
      await listMessages(conversationId),
    );
    if (!verification.verified) {
      return Response.json(
        { error: "unverified", note: verification.note },
        { status: 422 },
      );
    }
  }
  const created = await createInsight(parsed.data);

  // Create CONVERSATION→INSIGHT PRODUCED edge if conversationId provided.
  if (conversationId) {
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: conversationId,
      targetType: "INSIGHT",
      targetId: created.id,
      relationType: "PRODUCED",
      reason: reasonWithEvidence(undefined, evidence ?? ""),
    });
  }

  return Response.json(created);
}
