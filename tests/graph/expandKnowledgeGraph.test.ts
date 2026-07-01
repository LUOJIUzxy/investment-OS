import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createLink } from "@/lib/storage/knowledgeLinks";
import { expandKnowledgeGraph } from "@/lib/knowledgeGraph";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

// Chain: INSIGHT i1 —SUPPORTS→ PRINCIPLE p1 ; SKILL s1 —IMPLEMENTS→ PRINCIPLE p1
async function seedChain() {
  await createLink({
    sourceType: "INSIGHT",
    sourceId: "i1",
    targetType: "PRINCIPLE",
    targetId: "p1",
    relationType: "SUPPORTS",
  });
  await createLink({
    sourceType: "SKILL",
    sourceId: "s1",
    targetType: "PRINCIPLE",
    targetId: "p1",
    relationType: "IMPLEMENTS",
  });
}

describe("expandKnowledgeGraph", () => {
  it("reaches a 1-hop neighbor and a 2-hop neighbor from an insight seed", async () => {
    await seedChain();
    const reached = await expandKnowledgeGraph(
      [{ type: "INSIGHT", id: "i1" }],
      { maxDepth: 2 },
    );
    const byId = new Map(reached.map((r) => [`${r.type}:${r.id}`, r]));
    // 1 hop: the principle (via SUPPORTS)
    expect(byId.get("PRINCIPLE:p1")?.hops).toBe(1);
    // 2 hops: the skill that implements that principle (via the inbound IMPLEMENTS edge)
    expect(byId.get("SKILL:s1")?.hops).toBe(2);
    // the seed itself is not in the output
    expect(byId.has("INSIGHT:i1")).toBe(false);
  });

  it("respects maxDepth", async () => {
    await seedChain();
    const reached = await expandKnowledgeGraph(
      [{ type: "INSIGHT", id: "i1" }],
      { maxDepth: 1 },
    );
    const ids = reached.map((r) => `${r.type}:${r.id}`);
    expect(ids).toContain("PRINCIPLE:p1");
    expect(ids).not.toContain("SKILL:s1"); // 2 hops away, beyond maxDepth 1
  });

  it("is cycle-safe", async () => {
    // i1 —RELATED_TO→ i2 ; i2 —RELATED_TO→ i1  (a cycle)
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "INSIGHT",
      targetId: "i2",
      relationType: "RELATED_TO",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i2",
      targetType: "INSIGHT",
      targetId: "i1",
      relationType: "RELATED_TO",
    });
    const reached = await expandKnowledgeGraph(
      [{ type: "INSIGHT", id: "i1" }],
      { maxDepth: 5 },
    );
    // terminates, and i2 is reached exactly once; i1 (seed) not re-collected
    expect(reached.filter((r) => r.id === "i2")).toHaveLength(1);
    expect(reached.some((r) => r.id === "i1")).toBe(false);
  });

  it("carries the edge weight of the traversed relation", async () => {
    await seedChain();
    const reached = await expandKnowledgeGraph(
      [{ type: "INSIGHT", id: "i1" }],
      { maxDepth: 1 },
    );
    const p1 = reached.find((r) => r.id === "p1");
    // SUPPORTS is a strong semantic edge → weight > RELATED_TO's 0.5
    expect(p1!.edgeWeight).toBeGreaterThan(0.5);
  });

  it("takes max edge weight when two edges reach the same neighbor in the same layer", async () => {
    // Two edges from i1 to p1 with different relation types (different weights).
    // RELATED_TO = 0.5 (catch-all, always legal), SUPPORTS = 1.0
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "RELATED_TO",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    const reached = await expandKnowledgeGraph(
      [{ type: "INSIGHT", id: "i1" }],
      { maxDepth: 1 },
    );
    const p1 = reached.find((r) => r.type === "PRINCIPLE" && r.id === "p1");
    expect(p1).toBeDefined();
    // Must keep the MAX weight (SUPPORTS=1.0), not the first-seen (RELATED_TO=0.5)
    expect(p1!.edgeWeight).toBe(1.0);
  });

  it("traverses through a non-knowledge node to collect knowledge nodes beyond it", async () => {
    // CONVERSATION c1 —PRODUCED→ INSIGHT i1 (seed)
    // CONVERSATION c1 —RELATED_TO→ INSIGHT i2 (2 hops from seed via c1)
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "INSIGHT",
      targetId: "i1",
      relationType: "PRODUCED",
    });
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "INSIGHT",
      targetId: "i2",
      relationType: "RELATED_TO",
    });
    const reached = await expandKnowledgeGraph(
      [{ type: "INSIGHT", id: "i1" }],
      { maxDepth: 2 },
    );
    const ids = reached.map((r) => `${r.type}:${r.id}`);
    // i2 is reached through c1 at 2 hops
    expect(ids).toContain("INSIGHT:i2");
    // c1 (CONVERSATION) is NOT collected — not a knowledge type
    expect(ids).not.toContain("CONVERSATION:c1");
  });

  it("collects neighbors from multiple seeds", async () => {
    // Seed i1 reaches p1; seed i2 reaches p2 — independent paths
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i2",
      targetType: "PRINCIPLE",
      targetId: "p2",
      relationType: "SUPPORTS",
    });
    const reached = await expandKnowledgeGraph(
      [
        { type: "INSIGHT", id: "i1" },
        { type: "INSIGHT", id: "i2" },
      ],
      { maxDepth: 1 },
    );
    const ids = reached.map((r) => `${r.type}:${r.id}`);
    expect(ids).toContain("PRINCIPLE:p1");
    expect(ids).toContain("PRINCIPLE:p2");
  });
});
