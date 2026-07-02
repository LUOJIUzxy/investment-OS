import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, reviseInsight } from "@/lib/storage/insights";
import { createPrinciple } from "@/lib/storage/principles";
import { createLink } from "@/lib/storage/knowledgeLinks";
import { retrieveRelevantMemory } from "@/lib/memory";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
  await prisma.investmentSkill.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("graph-augmented retrieveRelevantMemory", () => {
  it("surfaces a graph-connected principle that does NOT keyword-match the message", async () => {
    // Insight keyword-matches; principle does NOT — but is linked SUPPORTS from the insight.
    const insight = await createInsight({
      title: "Chasing breakouts burns capital",
      content: "Momentum entries near highs repeatedly stopped me out.",
      source: "MANUAL",
      status: "GROWING",
    });
    const principle = await createPrinciple({
      title: "Protect the compounding process",
      content: "Avoid irreversible interruptions.",
      status: "CONFIRMED",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insight.id,
      targetType: "PRINCIPLE",
      targetId: principle.id,
      relationType: "SUPPORTS",
    });

    const mem = await retrieveRelevantMemory({
      latestUserMessage: "I keep chasing breakouts",
    });
    expect(mem.insights.map((i) => i.id)).toContain(insight.id); // keyword seed
    // graph-surfaced: the principle appears even though the message has no overlap with it
    expect(mem.principles.map((p) => p.id)).toContain(principle.id);
  });

  it("excludes a DEPRECATED graph-connected node", async () => {
    const insight = await createInsight({
      title: "Chasing breakouts burns capital",
      content: "...",
      source: "MANUAL",
      status: "GROWING",
    });
    const principle = await createPrinciple({
      title: "An outdated principle",
      content: "...",
      status: "DEPRECATED", // deprecated
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insight.id,
      targetType: "PRINCIPLE",
      targetId: principle.id,
      relationType: "SUPPORTS",
    });
    const mem = await retrieveRelevantMemory({
      latestUserMessage: "chasing breakouts",
    });
    expect(mem.principles.map((p) => p.id)).not.toContain(principle.id);
  });

  it("falls back to keyword-only when the graph is empty", async () => {
    await createInsight({
      title: "Position sizing discipline",
      content: "Scale down as conviction falls to bound regret.",
      source: "MANUAL",
      status: "DRAFT",
    });
    const mem = await retrieveRelevantMemory({
      latestUserMessage: "position sizing conviction",
    });
    expect(mem.insights.length).toBeGreaterThan(0); // keyword seed still works with no edges
  });

  // -------------------------------------------------------------------------
  // Ranking-order tests (AD-21): lock the comparator so a flipped sign fails.
  // -------------------------------------------------------------------------

  it("(a) orders seed before 1-hop before 2-hop within the same type", async () => {
    // A keyword-matches the message; B does not (1 hop via A); C does not (2 hops via B).
    const insightA = await createInsight({
      title: "Chasing breakouts loses money",
      content: "Momentum entries near breakouts stopped me out.",
      source: "MANUAL",
      status: "GROWING",
    });
    const insightB = await createInsight({
      title: "Risk management fundamentals",
      content: "Always define your risk before entering.",
      source: "MANUAL",
      status: "GROWING",
    });
    const insightC = await createInsight({
      title: "Journal your trades",
      content: "Weekly review reveals patterns over time.",
      source: "MANUAL",
      status: "GROWING",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insightA.id,
      targetType: "INSIGHT",
      targetId: insightB.id,
      relationType: "RELATED_TO",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insightB.id,
      targetType: "INSIGHT",
      targetId: insightC.id,
      relationType: "RELATED_TO",
    });

    const mem = await retrieveRelevantMemory({
      latestUserMessage: "I keep chasing breakouts",
      limit: 5,
    });

    const ids = mem.insights.map((i) => i.id);
    expect(ids[0]).toBe(insightA.id); // seed first
    expect(ids[1]).toBe(insightB.id); // 1 hop before 2 hops
    expect(ids[2]).toBe(insightC.id); // 2 hops last
  });

  it("(b) ranks higher-confidence node before lower-confidence at the same hop and edge weight", async () => {
    // A keyword-matches; B1 and B2 are both 1 hop via RELATED_TO (weight 0.5) — only confidence differs.
    const insightA = await createInsight({
      title: "Chasing breakouts loses money",
      content: "Momentum entries near breakouts stopped me out.",
      source: "MANUAL",
      status: "GROWING",
    });
    const insightB1 = await createInsight({
      title: "Position sizing rules",
      content: "Never risk more than two percent per trade.",
      source: "MANUAL",
      status: "GROWING",
      confidenceScore: 90,
    });
    const insightB2 = await createInsight({
      title: "Earnings calendar review",
      content: "Check earnings dates before entering any position.",
      source: "MANUAL",
      status: "GROWING",
      confidenceScore: 10,
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insightA.id,
      targetType: "INSIGHT",
      targetId: insightB1.id,
      relationType: "RELATED_TO",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insightA.id,
      targetType: "INSIGHT",
      targetId: insightB2.id,
      relationType: "RELATED_TO",
    });

    const mem = await retrieveRelevantMemory({
      latestUserMessage: "I keep chasing breakouts",
      limit: 5,
    });

    const ids = mem.insights.map((i) => i.id);
    const posA = ids.indexOf(insightA.id);
    const posB1 = ids.indexOf(insightB1.id);
    const posB2 = ids.indexOf(insightB2.id);
    expect(posA).toBe(0); // seed always first
    expect(posB1).toBeGreaterThan(-1);
    expect(posB2).toBeGreaterThan(-1);
    expect(posB1).toBeLessThan(posB2); // confidence 90 before confidence 10
  });

  it("excludes a superseded (non-deprecated) insight — only the current version is returned", async () => {
    // v1 is superseded by v2; neither is deprecated. Query matches both by title/content.
    const v1 = await createInsight({
      title: "Chasing breakouts burns capital",
      content: "Momentum entries near breakouts stopped me out repeatedly.",
      source: "MANUAL",
      status: "GROWING",
    });
    const v2 = await reviseInsight(v1.id, {
      title: "Chasing breakouts burns capital",
      content:
        "Momentum entries near breakouts stopped me out repeatedly. Revised rule: wait for pullback.",
      source: "MANUAL",
      status: "GROWING",
    });

    const mem = await retrieveRelevantMemory({
      latestUserMessage: "chasing breakouts momentum entries",
    });
    const ids = mem.insights.map((i) => i.id);
    expect(ids).toContain(v2.id); // current version must appear
    expect(ids).not.toContain(v1.id); // superseded version must NOT appear
  });

  it("(c) caps results at the given limit, keeping seed then closest hop", async () => {
    // Same A→B→C fixture as (a) but limit:2 should drop C.
    const insightA = await createInsight({
      title: "Chasing breakouts loses money",
      content: "Momentum entries near breakouts stopped me out.",
      source: "MANUAL",
      status: "GROWING",
    });
    const insightB = await createInsight({
      title: "Risk management fundamentals",
      content: "Always define your risk before entering.",
      source: "MANUAL",
      status: "GROWING",
    });
    const insightC = await createInsight({
      title: "Journal your trades",
      content: "Weekly review reveals patterns over time.",
      source: "MANUAL",
      status: "GROWING",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insightA.id,
      targetType: "INSIGHT",
      targetId: insightB.id,
      relationType: "RELATED_TO",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insightB.id,
      targetType: "INSIGHT",
      targetId: insightC.id,
      relationType: "RELATED_TO",
    });

    const mem = await retrieveRelevantMemory({
      latestUserMessage: "I keep chasing breakouts",
      limit: 2,
    });

    expect(mem.insights.length).toBe(2);
    expect(mem.insights.map((i) => i.id)).toEqual([insightA.id, insightB.id]);
  });
});
