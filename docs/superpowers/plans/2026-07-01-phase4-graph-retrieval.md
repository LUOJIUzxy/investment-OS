# Phase 4: Graph-based Memory Retrieval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make memory retrieval graph-augmented — keyword-seed, then BFS-expand over the existing `KnowledgeLink` edges — so coaching (`retrieveRelevantMemory`) and distillation (`DistillContext`) surface _connected_ knowledge (an insight's supporting principle, that principle's implementing skills), not just direct keyword hits.

**Architecture:** One shared, dependency-free traversal core over `KnowledgeLink` (pure SQLite; no vectors, embeddings, or new infra). Pipeline: **seed** (existing keyword `findRelated*`) → **expand** (BFS, `maxDepth` 2, visited-set, node cap; collect the 4 knowledge types) → **rank** (graph distance, edge-type weight, `confidenceScore`, recency; seeds first) → **exclude deprecated**. The `retrieveRelevantMemory` signature and `RelevantMemoryContext` shape are unchanged (AD-15); the distill route uses the same core to fill `DistillContext`.

**Tech Stack:** TypeScript, Prisma (SQLite dev), Vitest, Next.js route handler.

## Global Constraints

- **Branch base:** Phase 4 needs Phase 3's `deprecatedAt`/`deprecatedReason` columns + `DEPRECATED` status. If PR #8 (Phase 3) has merged to `main`, branch off `main`; otherwise branch off `feat/investment-os-v1.2-phase3-continuous-updating` (HEAD `24ef1dd`). Verify at branch time (`git merge-base --is-ancestor 24ef1dd main`).
- **Binding AD (spine):** AD-21 — graph-augmented retrieval over `KnowledgeLink`; **no vectors/embeddings/new infrastructure** (hard non-goal); one shared core for coaching + distillation; interface unchanged (AD-10/AD-15); exclude deprecated.
- **`retrieveRelevantMemory`'s signature and `RelevantMemoryContext` shape do NOT change.** Callers (`lib/ai/chat.ts`) stay untouched. Keyword-only is the fallback when the graph is empty (BFS returns nothing → seeds only).
- **BFS bounds:** `maxDepth` default **2**; a **visited set** (keyed `TYPE:id`) prevents cycles/re-visits; a **maxNodes** cap (default 50) bounds a dense graph. BFS may traverse THROUGH any node type (conversation/action/etc.) but only **collects** the four knowledge types: `INSIGHT`, `PRINCIPLE`, `SKILL`, `MISTAKE_PATTERN`.
- **Ranking order (best first):** keyword seeds before expanded nodes; then fewer hops; then higher edge-type weight; then higher `confidenceScore` (nulls last); then more recent `updatedAt`. Target-type priority is expressed structurally by the per-type arrays (each type ranked independently, capped by `limit`).
- **Exclude deprecated** at seed AND expansion: Insight/Principle with `status === "DEPRECATED"`, Skill/MistakePattern with `deprecatedAt != null`, are never returned.
- **All KnowledgeLink reads go through `getLinksFor`** (Phase 2). No new schema, no migration.
- **Explicit non-goals (do NOT implement):** vector/RAG, embeddings, any vector store; entity versioning / REVISE history; edge deletion/rewrite/re-point (AD-16(d) intact); transactional apply; two-existing-node MERGE; any change to Phase 3 apply semantics.
- Test runner: `npx vitest run <path>`. Tests reset tables with `prisma.<model>.deleteMany()` in `beforeEach`, `prisma.$disconnect()` in `afterAll`. Verify with `npx vitest run && npx tsc --noEmit` (Task 3 also `npx next build`).
- Commit after each task with a Conventional-Commits message.

---

## File Structure

- `lib/knowledgeGraph.ts` — **create**: `EDGE_WEIGHTS`, `KNOWLEDGE_TYPES`, `edgeWeight()`, `expandKnowledgeGraph()` (BFS core).
- `lib/memory.ts` — **modify**: add `graphAugmentedKnowledge()` (shared seed→expand→rank→filter, returns ranked hydrated rows per type); rework `retrieveRelevantMemory` to adapt it into `RelevantMemoryContext` (shape unchanged).
- `app/api/distill/route.ts` — **modify**: build `DistillContext` (`relatedInsights`/`relatedPrinciples`/`relatedSkills`/`relatedPatterns`) from `graphAugmentedKnowledge`.
- Tests: `tests/graph/expandKnowledgeGraph.test.ts`, `tests/memory/graphAugmentedMemory.test.ts`, `tests/api/distillContext.test.ts`.

---

### Task 1: KnowledgeLink BFS traversal core

**Files:**

- Create: `lib/knowledgeGraph.ts`
- Test: `tests/graph/expandKnowledgeGraph.test.ts`

**Interfaces:**

- Consumes: `getLinksFor(type, id)` from `@/lib/storage/knowledgeLinks`.
- Produces:
  - `EDGE_WEIGHTS: Record<string, number>` and `edgeWeight(relationType: string): number` (default 0.5 for unknown).
  - `KNOWLEDGE_TYPES: Set<string>` = `{ INSIGHT, PRINCIPLE, SKILL, MISTAKE_PATTERN }`.
  - `type GraphNodeRef = { type: string; id: string }`.
  - `type ReachedNode = { type: string; id: string; hops: number; edgeWeight: number }`.
  - `expandKnowledgeGraph(seeds: GraphNodeRef[], opts?: { maxDepth?: number; maxNodes?: number }): Promise<ReachedNode[]>` — BFS from seeds over `KnowledgeLink` (both directions), returns the reached **knowledge-type** nodes at hops ≥ 1 (seeds themselves are NOT included in the output), each with its minimum hop count and the best (max) edge weight on a shortest path. Cycle-safe (visited set), depth- and node-capped.

- [ ] **Step 1: Write the failing test**

Create `tests/graph/expandKnowledgeGraph.test.ts`:

```typescript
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/graph/expandKnowledgeGraph.test.ts`
Expected: FAIL — cannot find module `@/lib/knowledgeGraph`.

- [ ] **Step 3: Implement `lib/knowledgeGraph.ts`**

```typescript
/**
 * lib/knowledgeGraph.ts — Phase 4: BFS traversal over the KnowledgeLink graph.
 * Pure SQLite, no vectors/embeddings/infra (AD-21).
 */
import { getLinksFor } from "@/lib/storage/knowledgeLinks";

/** Relation-type weights for ranking (semantic edges above the RELATED_TO catch-all). */
export const EDGE_WEIGHTS: Record<string, number> = {
  SUPPORTS: 1.0,
  IMPLEMENTS: 1.0,
  PRODUCED: 0.8,
  DERIVED_FROM: 0.8,
  CONFIRMS: 0.7,
  VIOLATES: 0.7,
  CONTRADICTS: 0.6,
  UPDATES: 0.6,
  SUPERSEDES: 0.6,
  RELATED_TO: 0.5,
  MENTIONS: 0.4,
  DEPRECATES: 0.2,
};

export function edgeWeight(relationType: string): number {
  return EDGE_WEIGHTS[relationType] ?? 0.5;
}

/** The node types collected into retrieval context (knowledge layer). */
export const KNOWLEDGE_TYPES = new Set([
  "INSIGHT",
  "PRINCIPLE",
  "SKILL",
  "MISTAKE_PATTERN",
]);

export interface GraphNodeRef {
  type: string;
  id: string;
}
export interface ReachedNode {
  type: string;
  id: string;
  hops: number;
  edgeWeight: number;
}

const key = (type: string, id: string) => `${type}:${id}`;

/**
 * BFS from `seeds` over KnowledgeLink (both directions). Returns the reached
 * KNOWLEDGE-type nodes at hops ≥ 1 (seeds excluded), each with its minimum hop
 * count and the best edge weight on a shortest path. Traverses THROUGH any node
 * type but only collects knowledge types. Cycle-safe; depth- and node-capped.
 */
export async function expandKnowledgeGraph(
  seeds: GraphNodeRef[],
  opts: { maxDepth?: number; maxNodes?: number } = {},
): Promise<ReachedNode[]> {
  const maxDepth = opts.maxDepth ?? 2;
  const maxNodes = opts.maxNodes ?? 50;

  const visited = new Set<string>(seeds.map((s) => key(s.type, s.id)));
  const reached = new Map<string, ReachedNode>();
  let frontier: {
    type: string;
    id: string;
    hops: number;
    edgeWeight: number;
  }[] = seeds.map((s) => ({ type: s.type, id: s.id, hops: 0, edgeWeight: 1 }));

  for (let depth = 0; depth < maxDepth && frontier.length > 0; depth++) {
    const next: typeof frontier = [];
    for (const node of frontier) {
      if (visited.size > maxNodes) break;
      const links = await getLinksFor(node.type, node.id);
      for (const l of links) {
        // The neighbor is whichever end is NOT the current node.
        const isOut = l.sourceType === node.type && l.sourceId === node.id;
        const nType = isOut ? l.targetType : l.sourceType;
        const nId = isOut ? l.targetId : l.sourceId;
        const k = key(nType, nId);
        if (visited.has(k)) continue;
        visited.add(k);
        const hops = node.hops + 1;
        const w = edgeWeight(l.relationType);
        next.push({ type: nType, id: nId, hops, edgeWeight: w });
        if (KNOWLEDGE_TYPES.has(nType)) {
          // record with the best (max) edge weight if seen via multiple edges at this hop
          const existing = reached.get(k);
          if (!existing || w > existing.edgeWeight) {
            reached.set(k, { type: nType, id: nId, hops, edgeWeight: w });
          }
        }
      }
    }
    frontier = next;
  }
  return [...reached.values()];
}
```

> Note: `visited` seeds the seed keys so a seed is never re-collected. BFS records a knowledge node's FIRST (minimum) hop because `visited` blocks re-entry; the max-edge-weight tie-break only applies among edges discovered in the same expansion step.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/graph/expandKnowledgeGraph.test.ts`
Expected: PASS (all four).

- [ ] **Step 5: Full suite**

Run: `npx vitest run`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/knowledgeGraph.ts tests/graph/expandKnowledgeGraph.test.ts
git commit -m "feat: KnowledgeLink BFS traversal core (Phase 4, AD-21)"
```

---

### Task 2: Graph-augmented `retrieveRelevantMemory`

**Files:**

- Modify: `lib/memory.ts` (add `graphAugmentedKnowledge`; rework `retrieveRelevantMemory`)
- Test: `tests/memory/graphAugmentedMemory.test.ts`

**Interfaces:**

- Consumes: `expandKnowledgeGraph`, `edgeWeight` (Task 1); the existing module-local `tokenize`/`rank` in `lib/memory.ts`.
- Produces:
  - `graphAugmentedKnowledge(input: { latestUserMessage: string; limit?: number; maxDepth?: number }): Promise<{ insights: Insight[]; principles: Principle[]; skills: Skill[]; mistakePatterns: Pattern[] }>` — fetches all knowledge rows, keyword-seeds, BFS-expands, hydrates from the in-memory rows, EXCLUDES deprecated, ranks per type (seed → hops → edgeWeight → confidenceScore → recency), caps each at `limit`. Returns the ranked Prisma rows per type (callers map to their own shape).
  - `retrieveRelevantMemory` unchanged signature/return shape (AD-15), now backed by `graphAugmentedKnowledge`.

- [ ] **Step 1: Write the failing test**

Create `tests/memory/graphAugmentedMemory.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { createPrinciple } from "@/lib/storage/principles";
import { createLink } from "@/lib/storage/knowledgeLinks";
import { retrieveRelevantMemory } from "@/lib/memory";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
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
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory/graphAugmentedMemory.test.ts`
Expected: FAIL — the graph-connected principle (no keyword overlap) is NOT surfaced by today's keyword-only retrieval; the first test's principle assertion fails.

- [ ] **Step 3: Add `graphAugmentedKnowledge` + rework `retrieveRelevantMemory` in `lib/memory.ts`**

Add the imports at the top:

```typescript
import { expandKnowledgeGraph, edgeWeight } from "@/lib/knowledgeGraph";
```

Add the shared core (place after the existing helpers, before `retrieveRelevantMemory`). It reuses the module-local `tokenize` and `rank` helpers already in the file:

```typescript
type Deprecatable = { deprecatedAt?: Date | null; status?: string | null };
function isDeprecated(row: Deprecatable): boolean {
  return row.status === "DEPRECATED" || row.deprecatedAt != null;
}

interface GraphRanked {
  insights: Awaited<ReturnType<typeof prisma.investmentInsight.findMany>>;
  principles: Awaited<ReturnType<typeof prisma.investmentPrinciple.findMany>>;
  skills: Awaited<ReturnType<typeof prisma.investmentSkill.findMany>>;
  mistakePatterns: Awaited<ReturnType<typeof prisma.mistakePattern.findMany>>;
}

/**
 * Graph-augmented knowledge retrieval (AD-21): keyword-seed → BFS-expand →
 * hydrate (in-memory) → exclude deprecated → rank (seed, hops, edge weight,
 * confidenceScore, recency) → cap per type. Returns ranked Prisma rows per type.
 */
export async function graphAugmentedKnowledge(input: {
  latestUserMessage: string;
  limit?: number;
  maxDepth?: number;
}): Promise<GraphRanked> {
  const limit = input.limit ?? 3;
  const maxDepth = input.maxDepth ?? 2;
  const tokens = tokenize(input.latestUserMessage);
  const order = [{ updatedAt: "desc" as const }, { id: "desc" as const }];

  const [principles, insights, skills, patterns] = await Promise.all([
    prisma.investmentPrinciple.findMany({ orderBy: order }),
    prisma.investmentInsight.findMany({ orderBy: order }),
    prisma.investmentSkill.findMany({ orderBy: order }),
    prisma.mistakePattern.findMany({ orderBy: order }),
  ]);

  // In-memory row lookups by TYPE:id (hydration is free — everything is fetched).
  const rowOf = new Map<
    string,
    { row: Record<string, unknown>; type: string }
  >();
  for (const r of insights)
    rowOf.set(`INSIGHT:${r.id}`, { row: r, type: "INSIGHT" });
  for (const r of principles)
    rowOf.set(`PRINCIPLE:${r.id}`, { row: r, type: "PRINCIPLE" });
  for (const r of skills) rowOf.set(`SKILL:${r.id}`, { row: r, type: "SKILL" });
  for (const r of patterns)
    rowOf.set(`MISTAKE_PATTERN:${r.id}`, { row: r, type: "MISTAKE_PATTERN" });

  // 1) SEED: top keyword hits per type (excluding deprecated).
  const seedInsights = rank(
    insights.filter((r) => !isDeprecated(r)),
    tokens,
    (i) => [i.title, i.content],
    limit,
  );
  const seedPrinciples = rank(
    principles.filter((r) => !isDeprecated(r)),
    tokens,
    (p) => [p.title, p.content],
    limit,
  );
  const seedSkills = rank(
    skills.filter((r) => !isDeprecated(r)),
    tokens,
    (s) => [s.name, s.scenario, s.executionRule],
    limit,
  );
  const seedPatterns = rank(
    patterns.filter((r) => !isDeprecated(r)),
    tokens,
    (p) => [p.name, p.description],
    limit,
  );

  const seedRefs = [
    ...seedInsights.map((r) => ({ type: "INSIGHT", id: r.id })),
    ...seedPrinciples.map((r) => ({ type: "PRINCIPLE", id: r.id })),
    ...seedSkills.map((r) => ({ type: "SKILL", id: r.id })),
    ...seedPatterns.map((r) => ({ type: "MISTAKE_PATTERN", id: r.id })),
  ];
  const seedKeys = new Set(seedRefs.map((s) => `${s.type}:${s.id}`));

  // 2) EXPAND via BFS.
  const reached = await expandKnowledgeGraph(seedRefs, { maxDepth });

  // 3) Build candidates: seeds (hops 0) + reached (hops ≥ 1), grouped by type.
  interface Cand {
    type: string;
    id: string;
    isSeed: boolean;
    hops: number;
    edgeWeight: number;
  }
  const cands = new Map<string, Cand>();
  for (const s of seedRefs)
    cands.set(`${s.type}:${s.id}`, {
      ...s,
      isSeed: true,
      hops: 0,
      edgeWeight: 1,
    });
  for (const r of reached) {
    const k = `${r.type}:${r.id}`;
    if (!cands.has(k))
      cands.set(k, {
        type: r.type,
        id: r.id,
        isSeed: false,
        hops: r.hops,
        edgeWeight: r.edgeWeight,
      });
  }

  // 4) Hydrate + drop deprecated + rank per type + cap.
  function pickType(type: string): Record<string, unknown>[] {
    const list = [...cands.values()].filter((c) => c.type === type);
    const hydrated = list
      .map((c) => ({ c, entry: rowOf.get(`${type}:${c.id}`) }))
      .filter((x) => x.entry && !isDeprecated(x.entry!.row as Deprecatable));
    hydrated.sort((a, b) => {
      if (a.c.isSeed !== b.c.isSeed) return a.c.isSeed ? -1 : 1; // seeds first
      if (a.c.hops !== b.c.hops) return a.c.hops - b.c.hops; // closer first
      if (a.c.edgeWeight !== b.c.edgeWeight)
        return b.c.edgeWeight - a.c.edgeWeight; // stronger edge
      const ca = (a.entry!.row.confidenceScore as number | null) ?? -1;
      const cb = (b.entry!.row.confidenceScore as number | null) ?? -1;
      if (ca !== cb) return cb - ca; // higher confidence
      const ra = new Date(a.entry!.row.updatedAt as Date).getTime();
      const rb = new Date(b.entry!.row.updatedAt as Date).getTime();
      return rb - ra; // more recent
    });
    return hydrated.slice(0, limit).map((x) => x.entry!.row);
  }

  void seedKeys; // (kept for clarity; seeds already flagged on candidates)
  return {
    insights: pickType("INSIGHT") as GraphRanked["insights"],
    principles: pickType("PRINCIPLE") as GraphRanked["principles"],
    skills: pickType("SKILL") as GraphRanked["skills"],
    mistakePatterns: pickType(
      "MISTAKE_PATTERN",
    ) as GraphRanked["mistakePatterns"],
  };
}
```

Then replace the body of `retrieveRelevantMemory` to adapt the core (KEEP the exported signature + `RelevantMemoryContext` shape exactly):

```typescript
export async function retrieveRelevantMemory(input: {
  conversationId?: string;
  latestUserMessage: string;
  limit?: number;
}): Promise<RelevantMemoryContext> {
  const g = await graphAugmentedKnowledge({
    latestUserMessage: input.latestUserMessage,
    limit: input.limit,
  });
  return {
    principles: g.principles.map((p) => ({
      id: p.id,
      title: p.title,
      content: p.content,
    })),
    insights: g.insights.map((i) => ({
      id: i.id,
      title: i.title,
      content: i.content,
    })),
    skills: g.skills.map((s) => ({
      id: s.id,
      name: s.name,
      scenario: s.scenario,
      executionRule: s.executionRule,
    })),
    mistakePatterns: g.mistakePatterns.map((p) => ({
      id: p.id,
      key: p.key,
      name: p.name,
      description: p.description,
    })),
  };
}
```

> The old keyword-only body (the `rank(...).map(...)` blocks) is fully replaced. `tokenize`/`rank` remain — they're now used inside `graphAugmentedKnowledge`. `conversationId` stays in the signature (unused, as before). If the `as` casts trip `tsc`, narrow the `rowOf` value type to a small interface with the fields read (`id/title/content/name/scenario/executionRule/key/description/confidenceScore/updatedAt/status/deprecatedAt`) rather than `Record<string, unknown>`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/memory/graphAugmentedMemory.test.ts`
Expected: PASS (all three).

- [ ] **Step 5: Full suite + typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all PASS (the existing `tests/memory/retrieveRelevantMemory.test.ts` still passes — keyword hits remain, now graph-augmented; a keyword-only DB with no edges returns the same seeds), 0 type errors.

> If an existing memory test asserted an EXACT array (no graph edges in that test's fixture), it should still pass — with no edges, BFS returns nothing and the result is the keyword seeds, same as before. If any test breaks because it now also surfaces a graph neighbor its fixture happens to link, update that test to expect the (correct) graph-augmented result and note it in the report.

- [ ] **Step 6: Commit**

```bash
git add lib/memory.ts tests/memory/graphAugmentedMemory.test.ts
git commit -m "feat: graph-augmented retrieveRelevantMemory (seed+expand+rank, AD-21)"
```

---

### Task 3: Enrich `DistillContext` from the graph

**Files:**

- Modify: `app/api/distill/route.ts`
- Test: `tests/api/distillContext.test.ts`

**Interfaces:**

- Consumes: `graphAugmentedKnowledge` (Task 2).
- Produces: the distill route builds `DistillContext` with `relatedInsights`, `relatedPrinciples`, `relatedSkills`, `relatedPatterns` from `graphAugmentedKnowledge` (graph-augmented, deprecation-filtered), replacing the current keyword-only `findRelatedInsights`/`findRelatedPrinciples` pair. Shapes: `relatedInsights`/`relatedPrinciples` = `{ id, title, content }[]`; `relatedSkills` = `ScoredSkill[]` (`{ skill: { id, name, market, strategyType }, score }`); `relatedPatterns` = `{ id, key, name }[]`.

- [ ] **Step 1: Write the failing test**

Create `tests/api/distillContext.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { createPrinciple } from "@/lib/storage/principles";
import { createLink } from "@/lib/storage/knowledgeLinks";

// Capture the context handed to distillConversation.
const distillSpy = vi.fn();
vi.mock("@/lib/ai", () => ({
  getProvider: () => ({
    distillConversation: (conv: unknown, ctx: unknown) => {
      distillSpy(ctx);
      return Promise.resolve({
        conversationSummary: "s",
        insights: [],
        skills: [],
        journals: [],
        mistakePatterns: [],
        actions: [],
        reviews: [],
        suggestedLinks: [],
        updatesToExistingKnowledge: [],
      });
    },
  }),
}));

import { POST } from "@/app/api/distill/route";
import { createConversation, appendMessage } from "@/lib/storage/conversations";

function req(conversationId: string): Request {
  return new Request("http://test/api/distill", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ conversationId }),
  });
}
beforeEach(async () => {
  distillSpy.mockReset();
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
  await prisma.conversationMessage.deleteMany();
  await prisma.conversation.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("distill route builds graph-augmented DistillContext", () => {
  it("passes a graph-connected principle in relatedPrinciples", async () => {
    const insight = await createInsight({
      title: "Chasing breakouts burns capital",
      content: "Momentum entries stopped me out.",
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
    const convo = await createConversation({});
    await appendMessage(convo.id, {
      role: "USER",
      content: "I keep chasing breakouts and it burns capital",
    });

    const res = await POST(req(convo.id));
    expect(res.status).toBe(200);
    const ctx = distillSpy.mock.calls[0][0] as {
      relatedInsights: { id: string }[];
      relatedPrinciples: { id: string }[];
    };
    expect(ctx.relatedInsights.map((i) => i.id)).toContain(insight.id);
    expect(ctx.relatedPrinciples.map((p) => p.id)).toContain(principle.id); // graph-surfaced
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/api/distillContext.test.ts`
Expected: FAIL — the current route uses keyword-only `findRelatedPrinciples`, which won't surface the non-matching principle, so `relatedPrinciples` won't contain it.

- [ ] **Step 3: Rebuild the context in `app/api/distill/route.ts`**

Replace the `findRelatedInsights`/`findRelatedPrinciples` import + the context construction. New import:

```typescript
import { graphAugmentedKnowledge } from "@/lib/memory";
```

Replace the `relatedInsights`/`relatedPrinciples` search + the `distillConversation` call:

```typescript
const g = await graphAugmentedKnowledge({ latestUserMessage: seedText });

const result = await getProvider().distillConversation(conversation, {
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
```

> `seedText` is already computed in the route (the joined recent user-message text). `ScoredSkill.score` is required by the type; set `0` (the ordering is already carried by array position from the graph rank — the provider does not re-sort by this score). Remove the now-unused `findRelatedInsights`/`findRelatedPrinciples` import.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/api/distillContext.test.ts`
Expected: PASS.

- [ ] **Step 5: Full suite + typecheck + build**

Run: `npx vitest run && npx tsc --noEmit && npx next build`
Expected: all PASS, 0 type errors, build clean.

> The existing `tests/api/distill.test.ts` should still pass — it exercises the endpoint's shape/flow, which is unchanged; only the context passed to the provider is richer. If it asserted the exact `relatedInsights` wiring, confirm it still holds (graph-augmented ⊇ keyword-only).

- [ ] **Step 6: Commit**

```bash
git add "app/api/distill/route.ts" tests/api/distillContext.test.ts
git commit -m "feat: build graph-augmented DistillContext in the distill route (AD-21)"
```

---

## Self-Review

**Spec coverage:**

- Keyword/text seed nodes → Task 2 (`graphAugmentedKnowledge` seed step, reuses `findRelated*`-style keyword `rank`). ✓
- Traverse `KnowledgeLink` from seeds; pull connected insights/principles/skills + provenance → Task 1 BFS (traverses through provenance edges), Task 2 collects knowledge types. ✓
- Rank by graph distance, edge type, node confidence, recency, target-type priority → Task 2 comparator (hops, `edgeWeight`, `confidenceScore`, `updatedAt`; type priority = per-type arrays). ✓
- Enriched `DistillContext` (relatedInsights/Principles/Skills/Patterns) → Task 3. ✓
- AD-10/AD-15 interface compatible → `retrieveRelevantMemory` signature + `RelevantMemoryContext` unchanged (Task 2). ✓
- BFS, `maxDepth` 2, visited-set cycle avoidance, edge-type weighting, prefer high-confidence/close/recent → Task 1 + Task 2. ✓
- No vector DB / embeddings / new infra → none added; pure SQLite over `KnowledgeLink`. ✓
- Exclude deprecated → Task 2 `isDeprecated` filter at seed + candidate hydration. ✓

**Placeholder scan:** No TBD/"handle edge cases". The conditional notes (cast-narrowing in Task 2, possible existing-test updates in Tasks 2/3) give concrete guidance.

**Type consistency:** `expandKnowledgeGraph`/`ReachedNode`/`edgeWeight` (Task 1) are consumed unchanged by `graphAugmentedKnowledge` (Task 2). `graphAugmentedKnowledge`'s per-type return is adapted by both `retrieveRelevantMemory` (Task 2, → `RelevantMemoryContext`) and the distill route (Task 3, → `DistillContext`) — field names match each target shape. The comparator uses only fields present on the fetched rows (`confidenceScore`, `updatedAt`, `status`, `deprecatedAt`).

---

## Out of Scope (later, independent phases)

- **Vector / RAG retrieval** (embeddings, vector store) — a future swap behind the same `retrieveRelevantMemory`/`graphAugmentedKnowledge` interface (AD-15). Hard non-goal here.
- **Entity versioning / evolution history** (REVISE snapshots) — its own phase.
- **Edge revision** (delete/rewrite/re-point) — AD-16(d) intact.
- **Transactional apply, two-existing-node MERGE** — unchanged from Phase 3.
- **Phase 2.5** — legacy `related*Ids` reader cutover + column drop.
- Graph visualization.
