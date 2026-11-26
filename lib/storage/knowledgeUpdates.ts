import { getInsight, reviseInsight, updateInsightMeta } from "./insights";
import {
  getPrinciple,
  revisePrinciple,
  updatePrincipleMeta,
} from "./principles";
import { getSkill } from "./skills";
import { updateSkillMeta } from "./skills";
import { getMistakePattern, updateMistakePattern } from "./patterns";
import { createLink, deleteLinksFor } from "./knowledgeLinks";
import { prisma } from "./prisma";
import { deleteEmbedding } from "./nodeEmbeddings";
import { syncEmbedding } from "./embeddingSync";
import { InsightInput, PrincipleInput } from "@/lib/types";
import type {
  InsightInputT,
  KnowledgeUpdateInputT,
  PrincipleInputT,
} from "@/lib/types";

type ApplyResult = { ok: true } | { ok: false; error: string };

/** Provenance relation for a given updateType (AD-20). */
function relationFor(
  updateType: string,
): "UPDATES" | "CONFIRMS" | "DEPRECATES" {
  if (updateType === "CONFIRM") return "CONFIRMS";
  if (updateType === "DEPRECATE") return "DEPRECATES";
  return "UPDATES"; // APPEND | REVISE
}

type Undo = () => Promise<void>;

/**
 * Compensating action for a content op (APPEND/REVISE → new version row).
 * Call BEFORE revising: it records which versions already follow `prevId`, and
 * the returned undo deletes any that appeared afterwards — the new row, the
 * edges carried forward onto it and its embedding — then restores the prior
 * version's embedding, which revise removed. Diffing against a "before" set
 * also covers a failure inside revise itself (row created, edges half-copied),
 * where the new id never reaches the caller.
 */
async function undoNewVersions(
  type: "INSIGHT" | "PRINCIPLE",
  prevId: string,
  prevEmbeddingText: string,
): Promise<Undo> {
  const successors = async () => {
    const where = { previousVersionId: prevId };
    const rows =
      type === "INSIGHT"
        ? await prisma.investmentInsight.findMany({ where })
        : await prisma.investmentPrinciple.findMany({ where });
    return rows.map((r) => r.id);
  };
  const before = new Set(await successors());
  return async () => {
    for (const id of await successors()) {
      if (before.has(id)) continue;
      await deleteLinksFor(type, id);
      await deleteEmbedding(type, id).catch(() => {});
      if (type === "INSIGHT")
        await prisma.investmentInsight.delete({ where: { id } });
      else await prisma.investmentPrinciple.delete({ where: { id } });
    }
    await syncEmbedding(type, prevId, prevEmbeddingText).catch(() => {});
  };
}

/** The in-place lifecycle fields an update*Meta call can change. */
function lifecycleSnapshot(row: unknown) {
  const r = row as {
    status?: string;
    confidenceScore: number | null;
    deprecatedAt: Date | null;
    deprecatedReason: string | null;
  };
  return {
    ...(r.status !== undefined ? { status: r.status } : {}),
    confidenceScore: r.confidenceScore,
    deprecatedAt: r.deprecatedAt,
    deprecatedReason: r.deprecatedReason,
  };
}

/**
 * Apply an accepted update proposal, then record an additive provenance edge (AD-20).
 *
 * AD-23: content ops (APPEND/REVISE) for INSIGHT and PRINCIPLE are non-destructive —
 * they call revise* which creates a new version row. Lifecycle ops (CONFIRM/DEPRECATE)
 * call update*Meta (in-place).
 *
 * COMPENSATING UNDO — apply is two writes (the mutation, then its provenance
 * edge) and is not a DB transaction. Each mutation registers an undo first; if
 * anything after it throws, the undo runs before the error is returned, so a
 * failed apply leaves the knowledge base as it was and can simply be retried.
 * This removes rows and edges that the failed attempt itself created — it is
 * not an edit to the semantic graph (AD-16d / AD-20 still hold for applied
 * updates).
 *
 * KNOWN LIMITATION — the undo runs in this process. If the process is killed
 * between the two writes, nothing compensates and the mutation is left without
 * its provenance edge. Closing that gap needs a real DB transaction threaded
 * through revise* / carryForwardEdges / createLink.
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

  let undo: Undo | null = null;
  try {
    const now = new Date();
    // AD-20: for content ops, the provenance edge targets the NEW version id;
    // for lifecycle ops (CONFIRM/DEPRECATE) and SKILL/MISTAKE_PATTERN it targets
    // the original id (in-place mutation, same id).
    let provenanceTargetId = targetId;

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
          // AD-18: re-validate the assembled input against InsightInput Zod schema
          // before persisting. Throws a ZodError on invalid content; the outer
          // try/catch converts it to { ok: false, error: ... }.
          const parsedInsight = InsightInput.parse({
            title: insightTarget.title,
            content: newContent,
            source: insightTarget.source,
            status: insightTarget.status,
            ...(insightTarget.confidenceScore != null
              ? { confidenceScore: insightTarget.confidenceScore }
              : {}),
            ...(insightTarget.confidenceReason != null
              ? { confidenceReason: insightTarget.confidenceReason }
              : {}),
            tags: insightTarget.tags.map((t) => t.name),
          });
          undo = await undoNewVersions(
            "INSIGHT",
            targetId,
            `${insightTarget.title}\n${insightTarget.content}`,
          );
          const newInsight = await reviseInsight(targetId, parsedInsight);
          // AD-20: provenance edge targets the new version for content ops.
          provenanceTargetId = newInsight.id;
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
            const before = lifecycleSnapshot(target);
            undo = async () => {
              await prisma.investmentInsight.update({
                where: { id: targetId },
                data: before,
              });
              // Deprecation dropped the embedding; put it back.
              await syncEmbedding(
                "INSIGHT",
                targetId,
                `${insightTarget.title}\n${insightTarget.content}`,
              ).catch(() => {});
            };
            await updateInsightMeta(targetId, metaPatch);
          }
        }
      } else {
        // PRINCIPLE — mirrors INSIGHT branch (AD-23), minus tags/source.
        const principleTarget = target as unknown as {
          title: string;
          content: string;
          status: string;
          confidenceScore: number | null;
          confidenceReason: string | null;
        };

        if (contentOp) {
          // APPEND / REVISE → non-destructive new version (AD-23)
          const newContent =
            updateType === "APPEND"
              ? `${principleTarget.content}\n\n${proposedChange}`
              : proposedChange;
          // AD-18: re-validate the assembled input against PrincipleInput Zod
          // schema before persisting. Throws on invalid content.
          const parsedPrinciple = PrincipleInput.parse({
            title: principleTarget.title,
            content: newContent,
            status: principleTarget.status,
            ...(principleTarget.confidenceScore != null
              ? { confidenceScore: principleTarget.confidenceScore }
              : {}),
            ...(principleTarget.confidenceReason != null
              ? { confidenceReason: principleTarget.confidenceReason }
              : {}),
          });
          undo = await undoNewVersions(
            "PRINCIPLE",
            targetId,
            `${principleTarget.title}\n${principleTarget.content}`,
          );
          const newPrinciple = await revisePrinciple(targetId, parsedPrinciple);
          // AD-20: provenance edge targets the new version for content ops.
          provenanceTargetId = newPrinciple.id;
        } else {
          // CONFIRM / DEPRECATE → in-place lifecycle update (AD-23)
          const metaPatch: Parameters<typeof updatePrincipleMeta>[1] = {};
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
            const before = lifecycleSnapshot(target);
            undo = async () => {
              await prisma.investmentPrinciple.update({
                where: { id: targetId },
                data: before,
              });
              await syncEmbedding(
                "PRINCIPLE",
                targetId,
                `${principleTarget.title}\n${principleTarget.content}`,
              ).catch(() => {});
            };
            await updatePrincipleMeta(targetId, metaPatch);
          }
        }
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
        // Restores the fields only. A skill's embedding, dropped on
        // deprecation, comes back with the next `db:embed` backfill.
        const before = lifecycleSnapshot(target);
        undo = async () => {
          if (targetType === "SKILL")
            await prisma.investmentSkill.update({
              where: { id: targetId },
              data: before,
            });
          else
            await prisma.mistakePattern.update({
              where: { id: targetId },
              data: before,
            });
        };
        if (targetType === "SKILL") await updateSkillMeta(targetId, data);
        else await updateMistakePattern(targetId, data);
      }
    }

    // Additive provenance edge: CONVERSATION <relation> <targetType> (AD-20; via createLink, AD-16).
    // For content ops (APPEND/REVISE), provenanceTargetId is the NEW version id.
    // For lifecycle ops and SKILL/MISTAKE_PATTERN it equals the original targetId.
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: input.conversationId,
      targetType,
      targetId: provenanceTargetId,
      relationType: relationFor(updateType),
      reason: input.reason,
      confidenceScore,
    });

    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (undo) {
      try {
        await undo();
      } catch (undoErr) {
        const detail =
          undoErr instanceof Error ? undoErr.message : String(undoErr);
        return {
          ok: false,
          error: `${message} (and the undo failed: ${detail} — the update may be partly applied)`,
        };
      }
    }
    return { ok: false, error: message };
  }
}
