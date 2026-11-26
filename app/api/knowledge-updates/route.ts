import { applyKnowledgeUpdate } from "@/lib/storage/knowledgeUpdates";
import { listMessages } from "@/lib/storage/conversations";
import { readJsonBody } from "@/lib/api/json";
import { KnowledgeUpdateInput } from "@/lib/types";
import { reasonWithEvidence, verifyEvidence } from "@/lib/ai/verifyProposal";

/**
 * POST /api/knowledge-updates — apply an accepted update proposal (AD-18).
 *
 * Verify, then write: the proposal's `evidence` must be a quote the investor
 * actually wrote in the source conversation. The check is repeated here (not
 * trusted from the client) and a proposal that fails it is refused with 422
 * before anything is written. A verified quote is kept on the provenance edge.
 */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok)
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  const parsed = KnowledgeUpdateInput.safeParse(body.data);
  if (!parsed.success)
    return Response.json({ error: parsed.error.message }, { status: 400 });
  const { evidence, ...update } = parsed.data;
  const verification = verifyEvidence(
    evidence,
    await listMessages(update.conversationId),
  );
  if (!verification.verified)
    return Response.json(
      { error: "unverified", note: verification.note },
      { status: 422 },
    );
  const result = await applyKnowledgeUpdate({
    ...update,
    reason: reasonWithEvidence(update.reason, evidence ?? ""),
  });
  if (!result.ok)
    return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ ok: true });
}
