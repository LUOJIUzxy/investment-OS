import { getInsight, updateInsight } from "./insights";
import { getPrinciple, updatePrinciple } from "./principles";
import { getSkill } from "./skills";
import { updateSkillMeta } from "./skills";
import { getMistakePattern, updateMistakePattern } from "./patterns";
import { createLink } from "./knowledgeLinks";
import type { KnowledgeUpdateInputT } from "@/lib/types";

type ApplyResult = { ok: true } | { ok: false; error: string };

/** Provenance relation for a given updateType (AD-20). */
function relationFor(
  updateType: string,
): "UPDATES" | "CONFIRMS" | "DEPRECATES" {
  if (updateType === "CONFIRM") return "CONFIRMS";
  if (updateType === "DEPRECATE") return "DEPRECATES";
  return "UPDATES"; // APPEND | REVISE
}

/** Advance a DRAFT/GROWING/CONFIRMED status one step toward CONFIRMED. */
function confirmedStatus(): "CONFIRMED" {
  return "CONFIRMED";
}

/** Apply an accepted update proposal IN PLACE (AD-18), re-validated by the
 * entity's repo/Zod, then record an additive provenance edge (AD-20). */
export async function applyKnowledgeUpdate(
  input: KnowledgeUpdateInputT,
): Promise<ApplyResult> {
  const { targetType, targetId, updateType, proposedChange, confidenceScore } =
    input;

  // Content-shaped mutation is only defined for Insight/Principle.
  const contentOp = updateType === "APPEND" || updateType === "REVISE";
  if (contentOp && targetType !== "INSIGHT" && targetType !== "PRINCIPLE") {
    return {
      ok: false,
      error: `${updateType} is not supported for ${targetType}`,
    };
  }

  const now = new Date();

  if (targetType === "INSIGHT" || targetType === "PRINCIPLE") {
    const target =
      targetType === "INSIGHT"
        ? await getInsight(targetId)
        : await getPrinciple(targetId);
    if (!target) return { ok: false, error: "target not found" };

    const patch: Record<string, unknown> = {};
    if (updateType === "APPEND")
      patch.content = `${target.content}\n\n${proposedChange}`;
    else if (updateType === "REVISE") patch.content = proposedChange;
    else if (updateType === "CONFIRM") {
      patch.status = confirmedStatus();
      if (typeof confidenceScore === "number")
        patch.confidenceScore = confidenceScore;
    } else if (updateType === "DEPRECATE") {
      patch.status = "DEPRECATED";
      patch.deprecatedAt = now;
      patch.deprecatedReason = proposedChange;
    }
    // Route through the entity repo → re-validated by that entity's Zod at the API/repo layer.
    if (targetType === "INSIGHT") await updateInsight(targetId, patch);
    else await updatePrinciple(targetId, patch);
  } else {
    // SKILL | MISTAKE_PATTERN — CONFIRM/DEPRECATE only (content ops rejected above).
    const target =
      targetType === "SKILL"
        ? await getSkill(targetId)
        : await getMistakePattern(targetId);
    if (!target) return { ok: false, error: "target not found" };
    const data: {
      confidenceScore?: number;
      deprecatedAt?: Date;
      deprecatedReason?: string;
    } = {};
    if (updateType === "CONFIRM" && typeof confidenceScore === "number")
      data.confidenceScore = confidenceScore;
    else if (updateType === "DEPRECATE") {
      data.deprecatedAt = now;
      data.deprecatedReason = proposedChange;
    }
    if (targetType === "SKILL") await updateSkillMeta(targetId, data);
    else await updateMistakePattern(targetId, data);
  }

  // Additive provenance edge: CONVERSATION <relation> <targetType> (AD-20; via createLink, AD-16).
  await createLink({
    sourceType: "CONVERSATION",
    sourceId: input.conversationId,
    targetType,
    targetId,
    relationType: relationFor(updateType),
    reason: input.reason,
    confidenceScore,
  });

  return { ok: true };
}
