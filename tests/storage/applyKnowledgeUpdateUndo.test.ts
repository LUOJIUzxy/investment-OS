import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

/**
 * Failure injection: the provenance edge (CONVERSATION UPDATES|CONFIRMS|
 * DEPRECATES <target>) is the LAST write of an apply. Making only that write
 * fail simulates dying between the mutation and its provenance record.
 * Every other createLink call (seeding, carry-forward) runs for real.
 */
const failure = vi.hoisted(() => ({ provenance: false }));
vi.mock("@/lib/storage/knowledgeLinks", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@/lib/storage/knowledgeLinks")>();
  return {
    ...real,
    createLink: (input: Parameters<typeof real.createLink>[0]) => {
      if (
        failure.provenance &&
        input.sourceType === "CONVERSATION" &&
        ["UPDATES", "CONFIRMS", "DEPRECATES"].includes(input.relationType)
      ) {
        return Promise.reject(new Error("disk full"));
      }
      return real.createLink(input);
    },
  };
});

import { prisma } from "@/lib/storage/prisma";
import { createInsight, getInsight } from "@/lib/storage/insights";
import { createPrinciple, getPrinciple } from "@/lib/storage/principles";
import { createSkill, getSkill } from "@/lib/storage/skills";
import { createLink } from "@/lib/storage/knowledgeLinks";
import { applyKnowledgeUpdate } from "@/lib/storage/knowledgeUpdates";

beforeEach(async () => {
  failure.provenance = false;
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
  await prisma.investmentSkill.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function seedInsight() {
  const insight = await createInsight({
    title: "Protect compounding",
    content: "Discipline sustains it.",
    source: "MANUAL",
    status: "GROWING",
    confidenceScore: 40,
  });
  // An existing edge, so a revise has something to carry forward.
  await createLink({
    sourceType: "CONVERSATION",
    sourceId: "c0",
    targetType: "INSIGHT",
    targetId: insight.id,
    relationType: "PRODUCED",
  });
  return insight;
}

describe("applyKnowledgeUpdate — undo when the provenance edge cannot be written", () => {
  it("removes the new insight version and the edges copied onto it", async () => {
    const insight = await seedInsight();
    failure.provenance = true;

    const result = await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: insight.id,
      updateType: "REVISE",
      proposedChange: "Rewritten content.",
      conversationId: "c1",
    });

    expect(result).toEqual({ ok: false, error: "disk full" });
    // No orphan version: the original is still the only, current row.
    const rows = await prisma.investmentInsight.findMany();
    expect(rows.map((r) => r.id)).toEqual([insight.id]);
    expect(rows[0].content).toBe("Discipline sustains it.");
    // Only the edge that existed before the attempt remains.
    const links = await prisma.knowledgeLink.findMany();
    expect(links).toHaveLength(1);
    expect(links[0].targetId).toBe(insight.id);
  });

  it("removes the new principle version on a failed APPEND", async () => {
    const principle = await createPrinciple({
      title: "Size small",
      content: "Survive first.",
      status: "GROWING",
    });
    failure.provenance = true;

    const result = await applyKnowledgeUpdate({
      targetType: "PRINCIPLE",
      targetId: principle.id,
      updateType: "APPEND",
      proposedChange: "Then press.",
      conversationId: "c1",
    });

    expect(result).toEqual({ ok: false, error: "disk full" });
    const rows = await prisma.investmentPrinciple.findMany();
    expect(rows.map((r) => r.id)).toEqual([principle.id]);
    expect((await getPrinciple(principle.id))?.content).toBe("Survive first.");
    expect(await prisma.knowledgeLink.count()).toBe(0);
  });

  it("restores an insight's status and deprecation fields after a failed DEPRECATE", async () => {
    const insight = await seedInsight();
    failure.provenance = true;

    const result = await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: insight.id,
      updateType: "DEPRECATE",
      proposedChange: "No longer true.",
      conversationId: "c1",
    });

    expect(result.ok).toBe(false);
    const after = await getInsight(insight.id);
    expect(after?.status).toBe("GROWING");
    expect(after?.deprecatedAt).toBeNull();
    expect(after?.deprecatedReason).toBeNull();
  });

  it("restores an insight's status and confidence after a failed CONFIRM", async () => {
    const insight = await seedInsight();
    failure.provenance = true;

    const result = await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: insight.id,
      updateType: "CONFIRM",
      proposedChange: "Held up again.",
      confidenceScore: 90,
      conversationId: "c1",
    });

    expect(result.ok).toBe(false);
    const after = await getInsight(insight.id);
    expect(after?.status).toBe("GROWING");
    expect(after?.confidenceScore).toBe(40);
  });

  it("restores a skill after a failed DEPRECATE", async () => {
    const skill = await createSkill({
      name: "Buy on dip",
      market: "US_STOCKS",
      strategyType: "SHORT_TERM_SENTIMENT",
    });
    failure.provenance = true;

    const result = await applyKnowledgeUpdate({
      targetType: "SKILL",
      targetId: skill.id,
      updateType: "DEPRECATE",
      proposedChange: "outdated",
      conversationId: "c1",
    });

    expect(result.ok).toBe(false);
    const after = await getSkill(skill.id);
    expect(after?.deprecatedAt).toBeNull();
    expect(after?.deprecatedReason).toBeNull();
  });

  it("applies again cleanly once the failure is gone", async () => {
    const insight = await seedInsight();
    failure.provenance = true;
    const input = {
      targetType: "INSIGHT" as const,
      targetId: insight.id,
      updateType: "REVISE" as const,
      proposedChange: "Rewritten content.",
      conversationId: "c1",
    };
    await applyKnowledgeUpdate(input);
    failure.provenance = false;

    const retry = await applyKnowledgeUpdate(input);

    expect(retry).toEqual({ ok: true });
    // Exactly one new version — the failed attempt left nothing to collide with.
    const versions = await prisma.investmentInsight.findMany({
      where: { previousVersionId: insight.id },
    });
    expect(versions).toHaveLength(1);
    expect(versions[0].version).toBe(2);
    expect(versions[0].content).toBe("Rewritten content.");
  });
});
