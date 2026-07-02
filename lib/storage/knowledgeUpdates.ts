import { getInsight, reviseInsight, updateInsightMeta } from "./insights";
import { getPrinciple, updatePrinciple } from "./principles";
import { getSkill } from "./skills";
import { updateSkillMeta } from "./skills";
import { getMistakePattern, updateMistakePattern } from "./patterns";
import { createLink } from "./knowledgeLinks";
import { PrincipleInput } from "@/lib/types";
import type { InsightInputT, KnowledgeUpdateInputT } from "@/lib/types";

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
 * Apply an accepted update proposal, then record an additive provenance edge (AD-20).
 *
 * AD-23: INSIGHT content ops (APPEND/REVISE) are now non-destructive — they call
 * reviseInsight which creates a new version row. Lifecycle ops (CONFIRM/DEPRECATE)
 * for INSIGHT call updateInsightMeta (in-place). Principle continues to use
 * updatePrinciple (Task 6 will add versioning there).
 *
 * KNOWN LIMITATION — apply is NOT transactional: a rare DB failure between
 * the mutation and the additive provenance-edge write can leave the mutation
 * without its edge. This is acceptable for this phase (edges are additive
 * provenance per AD-20). A fully transactional apply is deferred.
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

      if (targetType === "INSIGHT") {
        // Cast: we know targetType === "INSIGHT" so target is InvestmentInsight with tags.
        // Double-cast through unknown because the union (Insight | Principle) doesn't
        // overlap with the Insight-specific shape (Principle lacks `source`/`tags`).
        const insightTarget = target as unknown as {
          title: string;
          content: string;
          source: string;
          status: string;
          confidenceScore: number | null;
          confidenceReason: string | null;
          tags: { name: string }[];
        };

        if (contentOp) {
          // APPEND / REVISE → non-destructive new version (AD-23)
          const newContent =
            updateType === "APPEND"
              ? `${insightTarget.content}\n\n${proposedChange}`
              : proposedChange;
          await reviseInsight(targetId, {
            title: insightTarget.title,
            content: newContent,
            source: insightTarget.source as InsightInputT["source"],
            status: insightTarget.status as InsightInputT["status"],
            ...(insightTarget.confidenceScore != null
              ? { confidenceScore: insightTarget.confidenceScore }
              : {}),
            ...(insightTarget.confidenceReason != null
              ? { confidenceReason: insightTarget.confidenceReason }
              : {}),
            tags: insightTarget.tags.map((t) => t.name),
          });
        } else {
          // CONFIRM / DEPRECATE → in-place lifecycle update (AD-23)
          const metaPatch: Parameters<typeof updateInsightMeta>[1] = {};
          if (updateType === "CONFIRM") {
            metaPatch.status = "CONFIRMED";
            if (typeof confidenceScore === "number")
              metaPatch.confidenceScore = confidenceScore;
          } else if (updateType === "DEPRECATE") {
            metaPatch.status = "DEPRECATED";
            metaPatch.deprecatedAt = now;
            metaPatch.deprecatedReason = proposedChange;
          }
          if (Object.keys(metaPatch).length > 0) {
            await updateInsightMeta(targetId, metaPatch);
          }
        }
      } else {
        // PRINCIPLE — Validate the patch with PrincipleInput.partial() before mutating (AD-6/AD-18).
        // parse() throws on invalid input — caught below → returns { ok: false, error } (→ route 400).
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
