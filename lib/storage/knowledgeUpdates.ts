import { getInsight, updateInsight } from "./insights";
import { getPrinciple, updatePrinciple } from "./principles";
import { getSkill } from "./skills";
import { updateSkillMeta } from "./skills";
import { getMistakePattern, updateMistakePattern } from "./patterns";
import { createLink } from "./knowledgeLinks";
import { InsightInput, PrincipleInput } from "@/lib/types";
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

/**
 * Apply an accepted update proposal IN PLACE (AD-18), re-validated by the
 * entity's repo/Zod, then record an additive provenance edge (AD-20).
 *
 * KNOWN LIMITATION — apply is NOT transactional: a rare DB failure between
 * the in-place mutation and the additive provenance-edge write can leave the
 * mutation without its edge. This is acceptable for this phase (edges are
 * additive provenance per AD-20; the mutation itself is Zod-valid). A fully
 * transactional apply is deferred — it would require threading a tx client
 * through the repos, conflicting with AD-18's route-through-repo rule.
 */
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

  try {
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
        patch.status = "CONFIRMED";
        if (typeof confidenceScore === "number")
          patch.confidenceScore = confidenceScore;
      } else if (updateType === "DEPRECATE") {
        patch.status = "DEPRECATED";
        patch.deprecatedAt = now;
        patch.deprecatedReason = proposedChange;
      }
      // Validate the patch with the entity's Zod (partial) before mutating (AD-6/AD-18).
      // InsightInput.partial()/PrincipleInput.partial() enforces field contracts
      // (content is a non-empty string, status is a valid enum, confidenceScore 0–100,
      // deprecatedAt is a date) on only the fields being updated.
      // parse() throws on invalid input — caught below → returns { ok: false, error } (→ route 400).
      if (targetType === "INSIGHT") {
        const validated = InsightInput.partial().parse(patch);
        await updateInsight(targetId, validated);
      } else {
        const validated = PrincipleInput.partial().parse(patch);
        await updatePrinciple(targetId, validated);
      }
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
      // A CONFIRM on a Skill/MistakePattern with no confidenceScore has nothing
      // to mutate — skip the (empty-data) update and let the CONFIRMS provenance
      // edge below record the confirmation. Avoids a pointless no-op write and is
      // robust to Prisma versions that reject `update({ data: {} })`.
      if (Object.keys(data).length > 0) {
        if (targetType === "SKILL") await updateSkillMeta(targetId, data);
        else await updateMistakePattern(targetId, data);
      }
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
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: message };
  }
}
