# Phase 2: KnowledgeLink Graph (model + 1-hop) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Introduce a generic `KnowledgeLink` edge entity (typed, allow-list-validated, polymorphic) as the source of truth for the knowledge graph, backfill the existing relation arrays into it, persist distillation's link suggestions, and show 1-hop "Related knowledge" on the insight detail page.

**Architecture:** One polymorphic `KnowledgeLink` table — `(sourceType, sourceId) —relationType→ (targetType, targetId)` plus `reason?`/`confidenceScore?` — with a `LEGAL_EDGES` allow-list enforced in `createLink` (and `RELATED_TO` exempt as the catch-all). No DB foreign keys (polymorphic), so integrity is app-level: entity `delete()` cascades its edges. The existing AD-9 `related*Ids` JSON-string arrays are **backfilled** into `KnowledgeLink` as `RELATED_TO` edges and keep being written for now; they are retired (columns dropped) in a separate later cleanup, not here.

**Tech Stack:** Next.js (App Router route handlers + client components), TypeScript, Prisma (SQLite dev), Zod, Vitest.

## Global Constraints

- **Branch base: `main`.** Phase 1 and 1.5 are now merged into `main` (linear). Cut the working branch from `main` — do NOT stack on a feature branch (that caused the prior PR tangle).
- **One generic table, no per-pair tables.** All edges live in `KnowledgeLink`. Adding a node type or relation type is an enum-const edit, never a schema change.
- **Enums are string-const arrays** (project convention — `as const` tuples in `lib/types.ts`, mirroring `INSIGHT_STATUSES`/`PRINCIPLE_STATUSES`), NOT Prisma `enum` blocks. Columns are `String`.
- **`KNOWLEDGE_OBJECT_TYPES`** = `CONVERSATION, CONVERSATION_MESSAGE, ACTION, REVIEW, JOURNAL, INSIGHT, PRINCIPLE, SKILL, MISTAKE_PATTERN, DECISION_CHECK` (10).
- **`KNOWLEDGE_RELATION_TYPES`** = `PRODUCED, SUPPORTS, CONTRADICTS, IMPLEMENTS, VIOLATES, CONFIRMS, UPDATES, SUPERSEDES, RELATED_TO, DERIVED_FROM, MENTIONS` (11).
- **Direction = active voice.** Edges stored `source <VERB> target`. Canonical `LEGAL_EDGES`: `CONVERSATION PRODUCED INSIGHT`, `INSIGHT SUPPORTS PRINCIPLE`, `SKILL IMPLEMENTS PRINCIPLE`, `ACTION VIOLATES SKILL`, `REVIEW CONFIRMS MISTAKE_PATTERN`.
- **`RELATED_TO` is allow-list-exempt** (any source type → any target type is legal for `RELATED_TO` only). Every _other_ relation type must match a `LEGAL_EDGES` triple or `createLink` throws.
- **The link's confidence field is named `confidenceScore` and is 0–100** — same name and scale as the knowledge entities (Phase 1/1.5). Do NOT name it `confidence`: that token means the legacy **1–5** scale everywhere else in this codebase (action/insight/skill), and reusing it for a 0–100 value re-opens the exact ambiguity Phase 1 closed.
- **Dedup:** `@@unique([sourceType, sourceId, targetType, targetId, relationType])`. `createLink` is idempotent (skips/returns existing on unique collision). Reject self-links (same type+id on both ends).
- **Integrity:** no DB FK; `deleteInsight` and `deleteConversation` must call `deleteLinksFor(type, id)` (deletes edges where the node is source OR target). Other entities have no delete path yet.
- **Backfill scope (this phase):** only `InvestmentInsight`'s 7 `related*Ids` arrays and `InvestmentPrinciple`'s 2 arrays → `RELATED_TO` edges. Other arrays (skills, decision-checks) are retired later.
- **Do NOT stop writing the legacy arrays in this phase.** They keep being written; KnowledgeLink is the read source for the new graph panel only. Column drop / reader cutover is a later cleanup phase.
- **Out of scope:** multi-hop/BFS traversal, graph-based memory retrieval (Phase 4); `UPDATES`/`SUPERSEDES` proposal flow (Phase 3); detail-page panels for principle/skill (insight page only this phase).
- Schema via `npx prisma db push && npx prisma generate` (SQLite dev), no migration file.
- Test runner: `npx vitest run <path>`. Tests reset tables with `prisma.<model>.deleteMany()` in `beforeEach`, `prisma.$disconnect()` in `afterAll`.
- Commit after each task with a Conventional-Commits message.

---

## File Structure

- `prisma/schema.prisma` — **modify**: add `KnowledgeLink` model.
- `lib/types.ts` — **modify**: add `KNOWLEDGE_OBJECT_TYPES`, `KNOWLEDGE_RELATION_TYPES`, `LEGAL_EDGES`, `KnowledgeLinkInput` Zod + type.
- `lib/storage/knowledgeLinks.ts` — **create**: `createLink`, `getLinksFor`, `deleteLinksFor`, `getRelatedKnowledge`, `backfillKnowledgeLinks`.
- `app/api/knowledge-links/route.ts` — **create**: `GET` (links for a node), `POST` (create).
- `prisma/backfill-knowledge-links.ts` — **create**: thin CLI wrapper around `backfillKnowledgeLinks`.
- `package.json` — **modify**: add `db:backfill-links` script.
- `lib/ai/provider.ts` — **modify**: extend `LinkSuggestion` + `DistillResultSchema` with `relationType`/`confidenceScore`.
- `app/discuss/DistillPanel.tsx` — **modify**: add a "Save link" affordance that POSTs accepted `suggestedLinks`.
- `lib/storage/insights.ts`, `lib/storage/conversations.ts` — **modify**: cascade `deleteLinksFor` in `delete*`.
- `app/insights/[id]/page.tsx` — **modify**: add a "Related knowledge" 1-hop panel.
- Tests: `tests/storage/knowledgeLinks.test.ts`, `tests/api/knowledgeLinks.test.ts`, `tests/storage/backfillKnowledgeLinks.test.ts`, `tests/ai/distillLinkContract.test.ts`, `tests/storage/cascadeLinks.test.ts`.

---

### Task 1: KnowledgeLink model + enums + allow-list + storage CRUD

**Files:**

- Modify: `prisma/schema.prisma` (add `KnowledgeLink`)
- Modify: `lib/types.ts` (add the consts + `KnowledgeLinkInput`)
- Create: `lib/storage/knowledgeLinks.ts`
- Test: `tests/storage/knowledgeLinks.test.ts`

**Interfaces:**

- Consumes: `prisma` from `@/lib/storage/prisma`.
- Produces:
  - DB model `KnowledgeLink` (columns below).
  - `KNOWLEDGE_OBJECT_TYPES`, `KNOWLEDGE_RELATION_TYPES`, `LEGAL_EDGES` (string[] of `"SOURCE RELATION TARGET"` keys), `KnowledgeLinkInput` Zod + `KnowledgeLinkInputT`.
  - `createLink(input: KnowledgeLinkInputT)` — validates allow-list + self-link, idempotent on the unique key, returns the row.
  - `getLinksFor(type: string, id: string)` — all links where the node is source OR target.
  - `deleteLinksFor(type: string, id: string)` — deletes those links, returns the count.

- [ ] **Step 1: Write the failing test**

Create `tests/storage/knowledgeLinks.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createLink,
  getLinksFor,
  deleteLinksFor,
} from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("knowledgeLinks storage", () => {
  it("creates a legal semantic edge with reason + confidenceScore", async () => {
    const link = await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
      reason: "the insight grounds the principle",
      confidenceScore: 70,
    });
    expect(link.id).toBeTruthy();
    expect(link.relationType).toBe("SUPPORTS");
    expect(link.confidenceScore).toBe(70);
  });

  it("rejects an illegal (source, relation, target) triple", async () => {
    await expect(
      createLink({
        sourceType: "CONVERSATION",
        sourceId: "c1",
        targetType: "SKILL",
        targetId: "s1",
        relationType: "IMPLEMENTS", // not a legal triple
      }),
    ).rejects.toThrow(/not a legal/i);
  });

  it("allows RELATED_TO between any two types (allow-list exempt)", async () => {
    const link = await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "SKILL",
      targetId: "s1",
      relationType: "RELATED_TO",
    });
    expect(link.relationType).toBe("RELATED_TO");
  });

  it("rejects a self-link", async () => {
    await expect(
      createLink({
        sourceType: "INSIGHT",
        sourceId: "i1",
        targetType: "INSIGHT",
        targetId: "i1",
        relationType: "RELATED_TO",
      }),
    ).rejects.toThrow(/self/i);
  });

  it("is idempotent on the unique key (no duplicate rows)", async () => {
    const a = await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    const b = await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    expect(b.id).toBe(a.id);
    expect(await prisma.knowledgeLink.count()).toBe(1);
  });

  it("getLinksFor returns links where the node is source OR target", async () => {
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "INSIGHT",
      targetId: "i1",
      relationType: "PRODUCED",
    });
    const links = await getLinksFor("INSIGHT", "i1");
    expect(links).toHaveLength(2); // one outbound, one inbound
  });

  it("deleteLinksFor removes all edges touching a node", async () => {
    await createLink({
      sourceType: "INSIGHT",
      sourceId: "i1",
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    const n = await deleteLinksFor("INSIGHT", "i1");
    expect(n).toBe(1);
    expect(await prisma.knowledgeLink.count()).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/knowledgeLinks.test.ts`
Expected: FAIL — cannot find module `@/lib/storage/knowledgeLinks` (and `knowledgeLink` not on the Prisma client).

- [ ] **Step 3: Add the schema model**

In `prisma/schema.prisma`, add after the `InvestmentPrinciple` model:

```prisma
// --- V1.2 Phase 2: KnowledgeLink (generic typed edge; polymorphic, no FKs) ---
model KnowledgeLink {
  id           String   @id @default(cuid())
  sourceType   String   // KNOWLEDGE_OBJECT_TYPES
  sourceId     String
  targetType   String
  targetId     String
  relationType String   // KNOWLEDGE_RELATION_TYPES
  reason       String?
  confidenceScore   Int?     // 0-100
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt

  @@unique([sourceType, sourceId, targetType, targetId, relationType])
  @@index([sourceType, sourceId])
  @@index([targetType, targetId])
}
```

- [ ] **Step 4: Push schema and regenerate the client**

Run: `npx prisma db push && npx prisma generate`
Expected: "Your database is now in sync with your Prisma schema".

- [ ] **Step 5: Add the enums, allow-list, and Zod input**

In `lib/types.ts`, after the `PrincipleInput`/`PrincipleInputT` block, add:

```typescript
export const KNOWLEDGE_OBJECT_TYPES = [
  "CONVERSATION",
  "CONVERSATION_MESSAGE",
  "ACTION",
  "REVIEW",
  "JOURNAL",
  "INSIGHT",
  "PRINCIPLE",
  "SKILL",
  "MISTAKE_PATTERN",
  "DECISION_CHECK",
] as const;
export type KnowledgeObjectType = (typeof KNOWLEDGE_OBJECT_TYPES)[number];

export const KNOWLEDGE_RELATION_TYPES = [
  "PRODUCED",
  "SUPPORTS",
  "CONTRADICTS",
  "IMPLEMENTS",
  "VIOLATES",
  "CONFIRMS",
  "UPDATES",
  "SUPERSEDES",
  "RELATED_TO",
  "DERIVED_FROM",
  "MENTIONS",
] as const;
export type KnowledgeRelationType = (typeof KNOWLEDGE_RELATION_TYPES)[number];

/** Legal `"SOURCE RELATION TARGET"` triples for SEMANTIC relations. RELATED_TO
 * is the allow-list-exempt catch-all and is NOT listed here. Extend this const
 * to add edges — no schema change needed. */
export const LEGAL_EDGES = [
  "CONVERSATION PRODUCED INSIGHT",
  "INSIGHT SUPPORTS PRINCIPLE",
  "SKILL IMPLEMENTS PRINCIPLE",
  "ACTION VIOLATES SKILL",
  "REVIEW CONFIRMS MISTAKE_PATTERN",
] as const;

export const KnowledgeLinkInput = z.object({
  sourceType: z.enum(KNOWLEDGE_OBJECT_TYPES),
  sourceId: z.string().min(1),
  targetType: z.enum(KNOWLEDGE_OBJECT_TYPES),
  targetId: z.string().min(1),
  relationType: z.enum(KNOWLEDGE_RELATION_TYPES),
  reason: z.string().optional(),
  confidenceScore: z.number().int().min(0).max(100).optional(),
});
export type KnowledgeLinkInputT = z.infer<typeof KnowledgeLinkInput>;
```

- [ ] **Step 6: Create the storage module**

Create `lib/storage/knowledgeLinks.ts`:

```typescript
import { prisma } from "./prisma";
import { LEGAL_EDGES } from "@/lib/types";
import type { KnowledgeLinkInputT } from "@/lib/types";

const LEGAL = new Set<string>(LEGAL_EDGES);

/** Throws if the (source, relation, target) triple is not legal. RELATED_TO is
 * always allowed (catch-all); every other relation must be in LEGAL_EDGES. */
function assertLegal(input: KnowledgeLinkInputT): void {
  if (
    input.sourceType === input.targetType &&
    input.sourceId === input.targetId
  ) {
    throw new Error("KnowledgeLink cannot be a self-link");
  }
  if (input.relationType === "RELATED_TO") return;
  const key = `${input.sourceType} ${input.relationType} ${input.targetType}`;
  if (!LEGAL.has(key)) {
    throw new Error(`"${key}" is not a legal knowledge edge`);
  }
}

/** Create an edge. Idempotent on the unique key: a duplicate returns the
 * existing row UNCHANGED — edge metadata (reason/confidenceScore) is immutable
 * after first write this phase; revising edges is Phase 3 (F3). Edges are NOT
 * referentially validated at write: createLink does not check the endpoints
 * exist. This is deliberate and symmetric — readers (getRelatedKnowledge)
 * tolerate dangling endpoints by falling back to an id slice (F5). */
export async function createLink(input: KnowledgeLinkInputT) {
  assertLegal(input);
  const where = {
    sourceType_sourceId_targetType_targetId_relationType: {
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      targetType: input.targetType,
      targetId: input.targetId,
      relationType: input.relationType,
    },
  };
  const existing = await prisma.knowledgeLink.findUnique({ where });
  if (existing) return existing;
  return prisma.knowledgeLink.create({ data: input });
}

/** All links where the node is the source OR the target. */
export function getLinksFor(type: string, id: string) {
  return prisma.knowledgeLink.findMany({
    where: {
      OR: [
        { sourceType: type, sourceId: id },
        { targetType: type, targetId: id },
      ],
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
}

/** Cascade helper: delete every edge touching a node. Returns the count removed. */
export async function deleteLinksFor(
  type: string,
  id: string,
): Promise<number> {
  const res = await prisma.knowledgeLink.deleteMany({
    where: {
      OR: [
        { sourceType: type, sourceId: id },
        { targetType: type, targetId: id },
      ],
    },
  });
  return res.count;
}
```

> Note: the compound-unique accessor name Prisma generates is
> `sourceType_sourceId_targetType_targetId_relationType`. If `prisma generate`
> produced a different name (it derives from the `@@unique` field order), use
> the exact name from the generated client — keep the field order in `@@unique`
> identical to the snippet so the name matches.

- [ ] **Step 7: Run test to verify it passes**

Run: `npx vitest run tests/storage/knowledgeLinks.test.ts`
Expected: PASS (all seven tests).

- [ ] **Step 8: Run the full suite to confirm no regressions**

Run: `npx vitest run`
Expected: all tests PASS.

- [ ] **Step 9: Commit**

```bash
git add prisma/schema.prisma lib/types.ts lib/storage/knowledgeLinks.ts tests/storage/knowledgeLinks.test.ts
git commit -m "feat: add KnowledgeLink model, allow-list, and storage CRUD"
```

---

### Task 2: API route + `getRelatedKnowledge` hydration

**Files:**

- Create: `app/api/knowledge-links/route.ts`
- Modify: `lib/storage/knowledgeLinks.ts` (add `getRelatedKnowledge`)
- Test: `tests/api/knowledgeLinks.test.ts`

**Interfaces:**

- Consumes: `createLink`, `getLinksFor` (Task 1); `KnowledgeLinkInput` from `@/lib/types`; `readJsonBody` from `@/lib/api/json`.
- Produces:
  - `GET /api/knowledge-links?type=&id=` → `getRelatedKnowledge(type, id)` result.
  - `POST /api/knowledge-links` → validates with `KnowledgeLinkInput`, 400 on bad body, else `createLink`.
  - `getRelatedKnowledge(type, id)` → `Promise<RelatedNode[]>` where `RelatedNode = { linkId: string; relationType: string; reason: string | null; confidenceScore: number | null; direction: "out" | "in"; node: { type: string; id: string; label: string } }`. Hydrates each neighbor's label via a per-type batched lookup.

- [ ] **Step 1: Write the failing test**

Create `tests/api/knowledgeLinks.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { GET, POST } from "@/app/api/knowledge-links/route";
import { createInsight } from "@/lib/storage/insights";
import { createPrinciple } from "@/lib/storage/principles";

function jsonReq(method: string, body: unknown): Request {
  return new Request("http://test/api/knowledge-links", {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("/api/knowledge-links", () => {
  it("POST creates a legal edge", async () => {
    const res = await POST(
      jsonReq("POST", {
        sourceType: "INSIGHT",
        sourceId: "i1",
        targetType: "PRINCIPLE",
        targetId: "p1",
        relationType: "SUPPORTS",
      }),
    );
    expect(res.status).toBe(200);
    const link = await res.json();
    expect(link.relationType).toBe("SUPPORTS");
  });

  it("POST rejects an invalid body with 400", async () => {
    const res = await POST(jsonReq("POST", { sourceType: "INSIGHT" }));
    expect(res.status).toBe(400);
  });

  it("POST rejects an illegal edge triple with 400", async () => {
    const res = await POST(
      jsonReq("POST", {
        sourceType: "CONVERSATION",
        sourceId: "c1",
        targetType: "SKILL",
        targetId: "s1",
        relationType: "IMPLEMENTS",
      }),
    );
    expect(res.status).toBe(400);
  });

  it("GET hydrates related nodes with labels and direction", async () => {
    const insight = await createInsight({
      title: "Discipline compounds returns",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
    });
    const principle = await createPrinciple({
      title: "Protect the Compounding Process",
      content: "...",
      status: "CONFIRMED",
    });
    await POST(
      jsonReq("POST", {
        sourceType: "INSIGHT",
        sourceId: insight.id,
        targetType: "PRINCIPLE",
        targetId: principle.id,
        relationType: "SUPPORTS",
      }),
    );
    const res = await GET(
      new Request(
        `http://test/api/knowledge-links?type=INSIGHT&id=${insight.id}`,
      ),
    );
    expect(res.status).toBe(200);
    const related = await res.json();
    expect(related).toHaveLength(1);
    expect(related[0].direction).toBe("out");
    expect(related[0].node.type).toBe("PRINCIPLE");
    expect(related[0].node.label).toBe("Protect the Compounding Process");
  });

  it("GET requires type and id", async () => {
    const res = await GET(new Request("http://test/api/knowledge-links"));
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/api/knowledgeLinks.test.ts`
Expected: FAIL — cannot find module `@/app/api/knowledge-links/route`.

- [ ] **Step 3: Add `getRelatedKnowledge` to the storage module**

Append to `lib/storage/knowledgeLinks.ts`:

```typescript
export interface RelatedNode {
  linkId: string;
  relationType: string;
  reason: string | null;
  confidenceScore: number | null;
  direction: "out" | "in";
  node: { type: string; id: string; label: string };
}

/** Resolve a display label for a batch of ids of one object type. Missing rows
 * resolve to a short id slice (dangling edge — tolerated, not hidden). */
async function labelsFor(
  type: string,
  ids: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const where = { id: { in: ids } } as const;
  switch (type) {
    case "INSIGHT": {
      for (const r of await prisma.investmentInsight.findMany({
        where,
        select: { id: true, title: true },
      }))
        out.set(r.id, r.title);
      break;
    }
    case "PRINCIPLE": {
      for (const r of await prisma.investmentPrinciple.findMany({
        where,
        select: { id: true, title: true },
      }))
        out.set(r.id, r.title);
      break;
    }
    case "SKILL": {
      for (const r of await prisma.investmentSkill.findMany({
        where,
        select: { id: true, name: true },
      }))
        out.set(r.id, r.name);
      break;
    }
    case "MISTAKE_PATTERN": {
      for (const r of await prisma.mistakePattern.findMany({
        where,
        select: { id: true, name: true },
      }))
        out.set(r.id, r.name);
      break;
    }
    case "CONVERSATION": {
      for (const r of await prisma.conversation.findMany({
        where,
        select: { id: true, title: true },
      }))
        out.set(r.id, r.title ?? "Conversation");
      break;
    }
    case "ACTION": {
      for (const r of await prisma.investmentAction.findMany({
        where,
        select: { id: true, asset: { select: { name: true } } },
      }))
        out.set(r.id, r.asset.name);
      break;
    }
    case "REVIEW": {
      for (const r of await prisma.investmentReview.findMany({
        where,
        select: { id: true },
      }))
        out.set(r.id, `Review ${r.id.slice(0, 8)}`);
      break;
    }
    case "JOURNAL": {
      for (const r of await prisma.investmentJournal.findMany({
        where,
        select: { id: true, title: true },
      }))
        out.set(r.id, r.title);
      break;
    }
    case "DECISION_CHECK": {
      for (const r of await prisma.decisionCheck.findMany({
        where,
        select: { id: true, summary: true },
      }))
        out.set(r.id, r.summary.slice(0, 60));
      break;
    }
    default:
      break; // CONVERSATION_MESSAGE etc. — fall through to id slice
  }
  for (const id of ids) if (!out.has(id)) out.set(id, id.slice(0, 8));
  return out;
}

/** 1-hop neighbors of a node, hydrated with a display label. */
export async function getRelatedKnowledge(
  type: string,
  id: string,
): Promise<RelatedNode[]> {
  const links = await getLinksFor(type, id);
  // The neighbor is whichever end is NOT (type,id).
  const neighbors = links.map((l) => {
    const out = l.sourceType === type && l.sourceId === id;
    return {
      link: l,
      direction: (out ? "out" : "in") as "out" | "in",
      neighborType: out ? l.targetType : l.sourceType,
      neighborId: out ? l.targetId : l.sourceId,
    };
  });
  // Batch label lookups per neighbor type.
  const byType = new Map<string, string[]>();
  for (const n of neighbors) {
    byType.set(n.neighborType, [
      ...(byType.get(n.neighborType) ?? []),
      n.neighborId,
    ]);
  }
  const labelMaps = new Map<string, Map<string, string>>();
  for (const [t, ids] of byType) labelMaps.set(t, await labelsFor(t, ids));
  return neighbors.map((n) => ({
    linkId: n.link.id,
    relationType: n.link.relationType,
    reason: n.link.reason,
    confidenceScore: n.link.confidenceScore,
    direction: n.direction,
    node: {
      type: n.neighborType,
      id: n.neighborId,
      label:
        labelMaps.get(n.neighborType)?.get(n.neighborId) ??
        n.neighborId.slice(0, 8),
    },
  }));
}
```

- [ ] **Step 4: Create the API route**

Create `app/api/knowledge-links/route.ts`:

```typescript
import { createLink, getRelatedKnowledge } from "@/lib/storage/knowledgeLinks";
import { readJsonBody } from "@/lib/api/json";
import { KnowledgeLinkInput } from "@/lib/types";

/** GET /api/knowledge-links?type=&id= — 1-hop related nodes for a node. */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type");
  const id = searchParams.get("id");
  if (!type || !id) {
    return Response.json(
      { error: "type and id are required" },
      { status: 400 },
    );
  }
  return Response.json(await getRelatedKnowledge(type, id));
}

/** POST /api/knowledge-links — create an edge (allow-list enforced in createLink). */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok) {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = KnowledgeLinkInput.safeParse(body.data);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.message }, { status: 400 });
  }
  try {
    return Response.json(await createLink(parsed.data));
  } catch (err) {
    // Illegal triple / self-link from createLink → 400 (caller error, not 500).
    return Response.json(
      { error: err instanceof Error ? err.message : "invalid link" },
      { status: 400 },
    );
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/api/knowledgeLinks.test.ts`
Expected: PASS (all five tests).

- [ ] **Step 6: Run the full suite + typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all PASS, 0 type errors.

- [ ] **Step 7: Commit**

```bash
git add app/api/knowledge-links/route.ts lib/storage/knowledgeLinks.ts tests/api/knowledgeLinks.test.ts
git commit -m "feat: add knowledge-links API + getRelatedKnowledge hydration"
```

---

### Task 3: Backfill existing relation arrays into KnowledgeLink

**Files:**

- Modify: `lib/storage/knowledgeLinks.ts` (add `backfillKnowledgeLinks`)
- Create: `prisma/backfill-knowledge-links.ts`
- Modify: `package.json` (add `db:backfill-links` script)
- Test: `tests/storage/backfillKnowledgeLinks.test.ts`

**Interfaces:**

- Consumes: `createLink` (Task 1); `parseIds` from `@/lib/storage/json`.
- Produces: `backfillKnowledgeLinks()` → `Promise<number>` (count of edges created this run). Idempotent (re-run creates 0 new). Migrates `InvestmentInsight`'s 7 `related*Ids` and `InvestmentPrinciple`'s 2 arrays to `RELATED_TO` edges.

- [ ] **Step 1: Write the failing test**

Create `tests/storage/backfillKnowledgeLinks.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { backfillKnowledgeLinks } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("backfillKnowledgeLinks", () => {
  it("converts an insight's related arrays into RELATED_TO edges", async () => {
    const insight = await createInsight({
      title: "Discipline compounds returns",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
      relatedSkillIds: ["s1", "s2"],
      relatedConversationIds: ["c1"],
    });
    const created = await backfillKnowledgeLinks();
    expect(created).toBe(3); // 2 skills + 1 conversation

    const links = await prisma.knowledgeLink.findMany();
    expect(links).toHaveLength(3);
    expect(links.every((l) => l.relationType === "RELATED_TO")).toBe(true);
    expect(
      links.every(
        (l) => l.sourceType === "INSIGHT" && l.sourceId === insight.id,
      ),
    ).toBe(true);
    const targets = links.map((l) => `${l.targetType}:${l.targetId}`).sort();
    expect(targets).toEqual(["CONVERSATION:c1", "SKILL:s1", "SKILL:s2"]);
  });

  it("is idempotent — a second run creates no new edges", async () => {
    await createInsight({
      title: "T",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
      relatedSkillIds: ["s1"],
    });
    expect(await backfillKnowledgeLinks()).toBe(1);
    expect(await backfillKnowledgeLinks()).toBe(0);
    expect(await prisma.knowledgeLink.count()).toBe(1);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/backfillKnowledgeLinks.test.ts`
Expected: FAIL — `backfillKnowledgeLinks` is not exported.

- [ ] **Step 3: Add `backfillKnowledgeLinks` to the storage module**

Append to `lib/storage/knowledgeLinks.ts`:

```typescript
import { parseIds } from "./json";

// (source entity type, array column, target object type) for the arrays migrated this phase.
const INSIGHT_ARRAYS: [string, string][] = [
  ["relatedActionIds", "ACTION"],
  ["relatedReviewIds", "REVIEW"],
  ["relatedJournalIds", "JOURNAL"],
  ["relatedSkillIds", "SKILL"],
  ["relatedInsightIds", "INSIGHT"],
  ["relatedConversationIds", "CONVERSATION"],
  ["relatedPrincipleIds", "PRINCIPLE"],
];
const PRINCIPLE_ARRAYS: [string, string][] = [
  ["relatedInsightIds", "INSIGHT"],
  ["relatedSkillIds", "SKILL"],
];

/** Backfill the legacy AD-9 JSON-string relation arrays into RELATED_TO edges.
 * Idempotent via createLink's unique-key short-circuit. Self-references (e.g. an
 * insight listing its own id) are skipped by createLink's self-link guard. */
export async function backfillKnowledgeLinks(): Promise<number> {
  let created = 0;
  const countBefore = await prisma.knowledgeLink.count();

  const insights = await prisma.investmentInsight.findMany();
  for (const row of insights) {
    for (const [col, targetType] of INSIGHT_ARRAYS) {
      for (const targetId of parseIds(
        (row as Record<string, unknown>)[col] as string,
      )) {
        if (targetType === "INSIGHT" && targetId === row.id) continue; // skip self
        await createLink({
          sourceType: "INSIGHT",
          sourceId: row.id,
          targetType,
          targetId,
          relationType: "RELATED_TO",
        });
      }
    }
  }

  const principles = await prisma.investmentPrinciple.findMany();
  for (const row of principles) {
    for (const [col, targetType] of PRINCIPLE_ARRAYS) {
      for (const targetId of parseIds(
        (row as Record<string, unknown>)[col] as string,
      )) {
        await createLink({
          sourceType: "PRINCIPLE",
          sourceId: row.id,
          targetType,
          targetId,
          relationType: "RELATED_TO",
        });
      }
    }
  }

  created = (await prisma.knowledgeLink.count()) - countBefore;
  return created;
}
```

> Note: `parseIds` is the existing helper in `lib/storage/json.ts` that turns a
> JSON-string id array column into `string[]` (already imported by the insight
> detail page). `KnowledgeLinkInputT` requires `targetType` to be a valid
> `KnowledgeObjectType` — the literals above all are.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/storage/backfillKnowledgeLinks.test.ts`
Expected: PASS (both tests).

- [ ] **Step 5: Add the CLI wrapper + npm script**

Create `prisma/backfill-knowledge-links.ts`:

```typescript
import { backfillKnowledgeLinks } from "@/lib/storage/knowledgeLinks";
import { prisma } from "@/lib/storage/prisma";

backfillKnowledgeLinks()
  .then((n) =>
    console.log(`Backfill complete: ${n} KnowledgeLink edge(s) created.`),
  )
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
```

In `package.json`, add to `scripts` (after `db:seed`):

```json
    "db:backfill-links": "tsx prisma/backfill-knowledge-links.ts",
```

- [ ] **Step 6: Run the backfill against the dev DB and the full suite**

Run: `npm run db:backfill-links`
Expected: `Backfill complete: N KnowledgeLink edge(s) created.` (re-running prints `0`).

Run: `npx vitest run`
Expected: all tests PASS.

- [ ] **Step 7: Commit**

```bash
git add lib/storage/knowledgeLinks.ts prisma/backfill-knowledge-links.ts package.json tests/storage/backfillKnowledgeLinks.test.ts
git commit -m "feat: backfill legacy relation arrays into KnowledgeLink (RELATED_TO)"
```

---

### Task 4: Persist distillation link suggestions

**Files:**

- Modify: `lib/ai/provider.ts` (extend `LinkSuggestion` + `DistillResultSchema`)
- Modify: `app/discuss/DistillPanel.tsx` (add a "Save link" button per suggestion)
- Test: `tests/ai/distillLinkContract.test.ts`

**Interfaces:**

- Consumes: `DistillResultSchema` (this file); `POST /api/knowledge-links` (Task 2).
- Produces: `LinkSuggestion` gains optional `relationType?: string` and `confidenceScore?: number`; `DistillResultSchema.suggestedLinks` validates the same. The distill panel POSTs an accepted suggestion to `/api/knowledge-links` (defaulting `relationType` to `"RELATED_TO"` when the model didn't supply one).

- [ ] **Step 1: Write the failing test**

Create `tests/ai/distillLinkContract.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { DistillResultSchema } from "@/lib/ai/provider";

const base = {
  conversationSummary: "s",
  insights: [],
  skills: [],
  journals: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  updatesToExistingKnowledge: [],
};

describe("DistillResultSchema suggestedLinks", () => {
  it("accepts a suggestedLink carrying relationType + confidenceScore", () => {
    const parsed = DistillResultSchema.parse({
      ...base,
      suggestedLinks: [
        {
          sourceType: "INSIGHT",
          sourceId: "i1",
          targetType: "PRINCIPLE",
          targetId: "p1",
          relationType: "SUPPORTS",
          confidenceScore: 65,
          reason: "grounds the principle",
        },
      ],
    });
    expect(parsed.suggestedLinks[0].relationType).toBe("SUPPORTS");
    expect(parsed.suggestedLinks[0].confidenceScore).toBe(65);
  });

  it("still accepts a suggestedLink WITHOUT relationType/confidenceScore (back-compat)", () => {
    const parsed = DistillResultSchema.parse({
      ...base,
      suggestedLinks: [
        {
          sourceType: "INSIGHT",
          sourceId: "i1",
          targetType: "SKILL",
          targetId: "s1",
          reason: "r",
        },
      ],
    });
    expect(parsed.suggestedLinks[0].relationType).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ai/distillLinkContract.test.ts`
Expected: FAIL — the first test fails because `relationType`/`confidenceScore` are stripped (not in the schema) so `.relationType` is `undefined`.

- [ ] **Step 3: Extend the contract in `lib/ai/provider.ts`**

In the `LinkSuggestion` interface (currently ends at `reason: string;`), add the two optional fields:

```typescript
export interface LinkSuggestion {
  sourceType: string;
  sourceId: string;
  targetType: string;
  targetId: string;
  reason: string;
  relationType?: string;
  confidenceScore?: number;
}
```

In `DistillResultSchema`, the `suggestedLinks` array object currently has `sourceType/sourceId/targetType/targetId/reason`. Add the two optional fields to that object:

```typescript
  suggestedLinks: z.array(
    z.object({
      sourceType: z.string(),
      sourceId: z.string(),
      targetType: z.string(),
      targetId: z.string(),
      reason: z.string(),
      relationType: z.string().optional(),
      confidenceScore: z.number().int().min(0).max(100).optional(),
    }),
  ),
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/ai/distillLinkContract.test.ts`
Expected: PASS (both tests).

- [ ] **Step 5: Add a "Save link" affordance in `app/discuss/DistillPanel.tsx`**

In the `suggestedLinks.map(...)` block (the `<Card title="Suggested links & updates">` section), add a button that POSTs the suggestion. Replace the existing suggested-link `<p>` body so each row offers to save:

```tsx
{
  result.suggestedLinks.map((l, idx) => {
    const href = hrefFor(l.targetType, l.targetId);
    return (
      <p key={`l${idx}`} style={{ fontSize: "0.8rem" }}>
        {l.reason}{" "}
        {href && (
          <Link href={href} style={{ color: "var(--accent)" }}>
            view target →
          </Link>
        )}{" "}
        <button
          type="button"
          onClick={async () => {
            await postJSON("/api/knowledge-links", {
              sourceType: l.sourceType,
              sourceId: l.sourceId,
              targetType: l.targetType,
              targetId: l.targetId,
              relationType: l.relationType ?? "RELATED_TO",
              reason: l.reason,
              confidenceScore: l.confidenceScore,
            });
          }}
        >
          Save link
        </button>
      </p>
    );
  });
}
```

> Note: `postJSON` and `hrefFor` are already imported/defined in this file (used
> by the other candidates). `l.relationType`/`l.confidenceScore` are now on the type
> from Step 3. A suggestion whose ids don't resolve will 400 from the route; that
> is acceptable for this phase (the model supplies real ids from the distillation
> context). No new error UI is required for the MVP.

- [ ] **Step 6: Run the full suite + typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all PASS, 0 type errors.

- [ ] **Step 7: Commit**

```bash
git add lib/ai/provider.ts app/discuss/DistillPanel.tsx tests/ai/distillLinkContract.test.ts
git commit -m "feat: persist distillation link suggestions via KnowledgeLink"
```

---

### Task 5: Cascade-on-delete + "Related knowledge" panel

**Files:**

- Modify: `lib/storage/insights.ts` (`deleteInsight`), `lib/storage/conversations.ts` (`deleteConversation`)
- Modify: `app/insights/[id]/page.tsx` (replace the legacy related-arrays block with the new 1-hop panel; remove the now-unused `RelatedLinks` helper + `parseIds` import)
- Test: `tests/storage/cascadeLinks.test.ts`

**Interfaces:**

- Consumes: `deleteLinksFor`, `getRelatedKnowledge` (Tasks 1–2).
- Produces: `deleteInsight`/`deleteConversation` remove the node's edges first; the insight detail page renders a 1-hop "Related knowledge" panel fetched from `GET /api/knowledge-links`.

- [ ] **Step 1: Write the failing test**

Create `tests/storage/cascadeLinks.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, deleteInsight } from "@/lib/storage/insights";
import { createLink } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("deleteInsight cascades KnowledgeLink edges", () => {
  it("removes edges where the insight is source or target", async () => {
    const insight = await createInsight({
      title: "T",
      content: "...",
      source: "MANUAL",
      status: "DRAFT",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: insight.id,
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });
    await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "INSIGHT",
      targetId: insight.id,
      relationType: "PRODUCED",
    });
    expect(await prisma.knowledgeLink.count()).toBe(2);

    await deleteInsight(insight.id);

    expect(await prisma.investmentInsight.count()).toBe(0);
    expect(await prisma.knowledgeLink.count()).toBe(0); // both edges gone
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/cascadeLinks.test.ts`
Expected: FAIL — `deleteInsight` still only deletes the insight; the two edges remain, so the final count is 2, not 0.

- [ ] **Step 3: Add cascade to the delete functions**

In `lib/storage/insights.ts`, replace `deleteInsight`:

```typescript
export async function deleteInsight(id: string) {
  await deleteLinksFor("INSIGHT", id);
  return prisma.investmentInsight.delete({ where: { id } });
}
```

Add the import at the top of `lib/storage/insights.ts`:

```typescript
import { deleteLinksFor } from "./knowledgeLinks";
```

In `lib/storage/conversations.ts`, replace `deleteConversation`:

```typescript
export async function deleteConversation(id: string) {
  await deleteLinksFor("CONVERSATION", id);
  return prisma.conversation.delete({ where: { id } });
}
```

Add the import at the top of `lib/storage/conversations.ts`:

```typescript
import { deleteLinksFor } from "./knowledgeLinks";
```

> Note: `prisma.conversation.delete` already cascade-deletes its messages via the
> schema relation; `deleteLinksFor("CONVERSATION", id)` additionally removes the
> polymorphic edges (which have no DB FK). Message-level edges are not created
> this phase, so only the conversation node's edges need clearing.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/storage/cascadeLinks.test.ts`
Expected: PASS.

- [ ] **Step 5: Add the "Related knowledge" panel to the insight detail page**

In `app/insights/[id]/page.tsx`, add a typed shape + state + fetch + render for the 1-hop neighbors. Near the other interfaces, add:

```tsx
interface RelatedNode {
  linkId: string;
  relationType: string;
  reason: string | null;
  confidenceScore: number | null;
  direction: "out" | "in";
  node: { type: string; id: string; label: string };
}
```

Inside the component, alongside the existing insight `useState`/fetch, add:

```tsx
const [related, setRelated] = useState<RelatedNode[]>([]);
useEffect(() => {
  if (!id) return;
  getJSON<RelatedNode[]>(`/api/knowledge-links?type=INSIGHT&id=${id}`)
    .then(setRelated)
    .catch(() => setRelated([]));
}, [id]);
```

> `id` here is the insight id already derived from `useParams()` in this
> component; reuse that variable (do not re-read params). `getJSON` is already
> imported at the top of the file.

Then **replace the legacy related-arrays block** with the new panel (F2 — without this, every neighbor renders twice: once from the `relatedXIds` arrays and once from the backfilled `KnowledgeLink` edges). In the returned JSX, delete the legacy block — the enclosing `<Card>` containing the five `<RelatedLinks .../>` invocations (`relatedConversationIds`/`relatedActionIds`/`relatedSkillIds`/`relatedInsightIds`/`relatedReviewIds`) and their `&& (... none yet ...)` empty-state — and render this panel in its place:

```tsx
{
  related.length > 0 && (
    <Card title="Related knowledge">
      {related.map((r) => (
        <p key={r.linkId} style={{ fontSize: "0.8rem", margin: "4px 0" }}>
          <span style={{ color: "var(--muted)" }}>
            {r.direction === "out" ? "→" : "←"}{" "}
            {r.relationType.toLowerCase().replace(/_/g, " ")} (
            {r.node.type.toLowerCase()}):
          </span>{" "}
          {r.node.label}
          {r.reason ? ` — ${r.reason}` : ""}
        </p>
      ))}
    </Card>
  );
}
```

> After deleting the legacy block, the `RelatedLinks` helper component (defined
> near the top of this file) and the `parseIds` import become unused — **remove
> both** so the build stays warning-free. Leave the `Insight` interface's
> `relatedXIds` string fields in place: they're harmless type fields, and the
> columns are retained per the staged-migration constraint (other readers/writers
> are untouched this phase). The new panel has no empty-state — when a node has no
> edges, no "Related knowledge" Card renders, which is the intended behavior.

- [ ] **Step 6: Run the full suite + typecheck + build**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all PASS, 0 type errors.

Run: `npx next build` (catches a client/server boundary or import error the unit tests can't).
Expected: build succeeds.

- [ ] **Step 7: Commit**

```bash
git add lib/storage/insights.ts lib/storage/conversations.ts "app/insights/[id]/page.tsx" tests/storage/cascadeLinks.test.ts
git commit -m "feat: cascade KnowledgeLink on delete + Related knowledge panel"
```

---

## Self-Review

**Spec coverage (Phase 2 = KnowledgeLink entity + link creation during distillation + related-knowledge on detail pages):**

- Generic `KnowledgeLink` entity (model, enums, allow-list) → Task 1. ✓
- API + hydration → Task 2. ✓
- Backfill legacy arrays → RELATED_TO (the "migrate to single source of truth," staged) → Task 3. ✓
- Link creation during distillation → Task 4. ✓
- Related-knowledge on the (insight) detail page → Task 5. ✓
- App-level cascade integrity → Task 5. ✓
- Deferred items (array cutover/column drop, BFS traversal/graph retrieval, principle/skill panels, UPDATES/SUPERSEDES) → Global Constraints "Out of scope". ✓

**Placeholder scan:** No TBD/"handle edge cases"/"similar to Task N". Every code step shows full code. The one conditional note (Prisma compound-unique accessor name in Task 1) gives the exact expected name and how to adapt if it differs — not a hand-wave.

**Type consistency:** `KnowledgeLinkInputT` (Task 1) is consumed unchanged by Tasks 2–3 and the API route. `createLink`/`getLinksFor`/`deleteLinksFor`/`getRelatedKnowledge`/`backfillKnowledgeLinks` names are identical across definition (Tasks 1–3) and consumers (Tasks 2–5). `RelatedNode` shape is defined identically in `knowledgeLinks.ts` (Task 2) and the insight page (Task 5). `LinkSuggestion`'s new optional fields (Task 4) match the `DistillResultSchema` additions. `LEGAL_EDGES` keys (`"SOURCE RELATION TARGET"`) match the `assertLegal` key construction.

---

## Out of Scope (later phases)

- **Phase 2.5 cleanup:** flip the ~19 `related*Ids` read/write sites to KnowledgeLink subsystem-by-subsystem, then drop the array columns. Migrate the remaining arrays (skills `relatedCaseIds`, decision-check id arrays).
- **Phase 3:** `UPDATES`/`SUPERSEDES` edges from the distillation update-proposal flow; `KnowledgeUpdateProposal`.
- **Phase 4:** multi-hop BFS traversal over `KnowledgeLink`; graph-based `retrieveRelevantMemory`; principle/skill evolution history.
- Related-knowledge panels on principle/skill/pattern detail pages (insight only this phase).
