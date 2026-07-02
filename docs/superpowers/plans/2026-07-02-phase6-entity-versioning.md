# Phase 6: Entity Versioning / Evolution History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make REVISE non-destructive and uniform across Insight / Principle / Skill — a content change creates a new version; the prior version is retained as history; lifecycle changes (confidence/status/deprecation) stay in-place.

**Architecture (AD-23):** Insight and Principle gain the two version columns Skill already has (`version`, `previousVersionId`). "Current version" = the row with no successor, queried through ONE shared helper used by every reader of all three types (Skill's existing reader sites retrofitted onto it). Each entity gets the `reviseSkill`/`updateSkillMeta` split: `revise*` creates a new version and carries all KnowledgeLink edges forward; `update*Meta` mutates the current row in place. Retrieval/list/search/dashboard/distill readers exclude superseded versions exactly where they already exclude deprecated. Version lineage is the scalar `previousVersionId` FK, never a graph edge.

**Tech Stack:** Prisma 6 / SQLite (`prisma db push`, no migration files), Next.js App Router, TypeScript, Zod, Vitest.

## Global Constraints

- **AD-23 is binding.** REVISE non-destructive; uniform across Insight/Principle/Skill; "current = no successor" via ONE shared helper used by all readers of all three types. Content changes → `revise*` (new version); lifecycle changes (confidenceScore/status/deprecatedAt/deprecatedReason) → `update*Meta` (in place). **No content-mutation path may remain.**
- **AD-18 (amended):** `applyKnowledgeUpdate` — `APPEND` (content = old + proposedChange) and `REVISE` (content = proposedChange) → `revise*`; `CONFIRM`/`DEPRECATE` → `update*Meta`.
- **AD-21 (amended):** retrievable predicate := `(not deprecated) AND (is current version)`. Exclude superseded at the SAME points deprecated is excluded (`lib/memory.ts` seed + expand, entity lists, dashboard, search `findRelated*`). Full version chain shown ONLY on detail pages.
- **AD-16 / AD-20:** edges only via `createLink`; edge metadata immutable; **no edge deleted/re-pointed**. Carry-forward ADDS equivalent edges on the new version id; prior-version edges remain. Node deletes still call `deleteLinksFor` (AD-16c).
- **Lineage is scalar `previousVersionId`, NOT a KnowledgeLink edge.** The ego-graph must not show version chains.
- **No new dependency.** Operational envelope unchanged (local SQLite, single user). `version`/`previousVersionId` are repo-managed, NOT fields in `InsightInput`/`PrincipleInput` Zod.
- **Skill schema is untouched and there is NO data backfill** — Insight/Principle adopt Skill's existing shape; Skill's readers are migrated onto the shared helper.
- **DecisionCheck is out of scope** (not versioned knowledge). MistakePattern is NOT versioned (only Insight/Principle/Skill).
- Verify each task: `npx vitest run`, `npx tsc --noEmit`; schema task also `npx prisma db push`; UI/route tasks also `npx next build`. Deterministic test ordering (tie-break by id). Commit after each task (Conventional Commits).

---

## File Structure

- `prisma/schema.prisma` — **modify**: add `version`/`previousVersionId` self-relation to `InvestmentInsight` + `InvestmentPrinciple`.
- `lib/storage/versioning.ts` — **create**: `filterCurrent`, `carryForwardEdges` (shared by all three repos + readers).
- `lib/storage/insights.ts` — **modify**: add `reviseInsight` + `updateInsightMeta`; `listInsights` returns current only; remove content-mutating `updateInsight`.
- `lib/storage/principles.ts` — **modify**: add `revisePrinciple` + `updatePrincipleMeta`; `listPrinciples` current only; remove content-mutating `updatePrinciple`.
- `lib/storage/skills.ts` — **modify**: `reviseSkill` carries forward ALL edges via `carryForwardEdges`; `listSkills` current only.
- `lib/storage/knowledgeUpdates.ts` — **modify**: apply routes APPEND/REVISE→`revise*`, CONFIRM/DEPRECATE→`update*Meta`.
- `lib/memory.ts`, `lib/search/index.ts`, `lib/dashboard.ts` — **modify**: exclude superseded (+ dashboard/skill readers onto shared helper).
- `app/api/insights/[id]/route.ts`, `app/api/principles/[id]/route.ts` — **modify**: `POST` = revise, `PATCH` = meta.
- `app/insights/[id]/page.tsx`, `app/principles/[id]/page.tsx` — **modify**: version-history chain + content edit → revise.
- Tests under `tests/storage`, `tests/api`, `tests/ui`, plus `tests/memory`/`tests/search`/`tests/dashboard` as those exist.

---

### Task 1: Schema + shared versioning helper

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `lib/storage/versioning.ts`
- Test: `tests/storage/versioning.test.ts`

**Interfaces:**

- Produces:
  - `filterCurrent<T extends { id: string; previousVersionId?: string | null }>(rows: T[]): T[]` — returns only rows whose `id` is not any row's `previousVersionId` (i.e. no successor within the set).
  - `carryForwardEdges(nodeType: KnowledgeObjectType, fromId: string, toId: string): Promise<void>` — for every KnowledgeLink incident to `(nodeType, fromId)` (via `getLinksFor`), create the equivalent edge on `toId` via `createLink` (swapping only the endpoint that matched `(nodeType, fromId)`). Idempotent (relies on `createLink`'s idempotency).

- [ ] **Step 1: Write the failing test**

Create `tests/storage/versioning.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { filterCurrent, carryForwardEdges } from "@/lib/storage/versioning";
import { createLink, getLinksFor } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("filterCurrent", () => {
  it("drops rows that are superseded (their id is another row's previousVersionId)", () => {
    const rows = [
      { id: "v1", previousVersionId: null },
      { id: "v2", previousVersionId: "v1" }, // supersedes v1
      { id: "other", previousVersionId: null },
    ];
    expect(
      filterCurrent(rows)
        .map((r) => r.id)
        .sort(),
    ).toEqual(["other", "v2"]);
  });
  it("keeps all when nothing is superseded", () => {
    const rows = [
      { id: "a", previousVersionId: null },
      { id: "b", previousVersionId: null },
    ];
    expect(filterCurrent(rows)).toHaveLength(2);
  });
});

describe("carryForwardEdges", () => {
  it("copies edges incident to the old version onto the new version, both directions", async () => {
    // old INSIGHT i1: outgoing SUPPORTS→PRINCIPLE p1, incoming PRODUCED from CONVERSATION c1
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

    await carryForwardEdges("INSIGHT", "i1", "i2");

    const links = await getLinksFor("INSIGHT", "i2");
    expect(
      links.some(
        (l) =>
          l.sourceType === "INSIGHT" &&
          l.sourceId === "i2" &&
          l.targetType === "PRINCIPLE" &&
          l.targetId === "p1" &&
          l.relationType === "SUPPORTS",
      ),
    ).toBe(true);
    expect(
      links.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.targetType === "INSIGHT" &&
          l.targetId === "i2" &&
          l.relationType === "PRODUCED",
      ),
    ).toBe(true);
    // old version keeps its edges (immutable, AD-16d)
    expect((await getLinksFor("INSIGHT", "i1")).length).toBe(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/versioning.test.ts`
Expected: FAIL — module `@/lib/storage/versioning` not found.

- [ ] **Step 3: Add schema columns**

In `prisma/schema.prisma`, add to BOTH `model InvestmentInsight` and `model InvestmentPrinciple` (copy the exact shape from `InvestmentSkill` lines 92–94, adjusting the relation name so it's unique per model):

For `InvestmentInsight`:

```prisma
  version           Int                @default(1)
  previousVersionId String?
  previousVersion   InvestmentInsight? @relation("InsightVersions", fields: [previousVersionId], references: [id])
  nextVersions      InvestmentInsight[] @relation("InsightVersions")
```

For `InvestmentPrinciple`:

```prisma
  version           Int                  @default(1)
  previousVersionId String?
  previousVersion   InvestmentPrinciple? @relation("PrincipleVersions", fields: [previousVersionId], references: [id])
  nextVersions      InvestmentPrinciple[] @relation("PrincipleVersions")
```

(Match the existing field alignment/formatting in each model. The `nextVersions` back-relation is required by Prisma for a self-relation; it is not otherwise used.)

Then run: `npx prisma db push` and `npx prisma generate`.

- [ ] **Step 4: Implement the helper**

Create `lib/storage/versioning.ts`:

```ts
import { getLinksFor, createLink } from "./knowledgeLinks";
import type { KnowledgeObjectType } from "./knowledgeLinks";

/** A row that participates in a version chain. */
export type Versioned = { id: string; previousVersionId?: string | null };

/**
 * AD-23: the "current" version of an entity is the row with NO successor —
 * i.e. its id is not any row's previousVersionId within the given set.
 * Pure; callers pass the full set of rows of one entity type.
 */
export function filterCurrent<T extends Versioned>(rows: T[]): T[] {
  const superseded = new Set(
    rows.map((r) => r.previousVersionId).filter((v): v is string => v != null),
  );
  return rows.filter((r) => !superseded.has(r.id));
}

/**
 * AD-23: on revise, copy every KnowledgeLink edge incident to the prior
 * version onto the new version id (via createLink — AD-16). The prior
 * version's edges REMAIN (immutable, AD-16d). Idempotent.
 */
export async function carryForwardEdges(
  nodeType: KnowledgeObjectType,
  fromId: string,
  toId: string,
): Promise<void> {
  const links = await getLinksFor(nodeType, fromId);
  for (const l of links) {
    if (l.sourceType === nodeType && l.sourceId === fromId) {
      await createLink({
        sourceType: nodeType,
        sourceId: toId,
        targetType: l.targetType,
        targetId: l.targetId,
        relationType: l.relationType,
      });
    }
    if (l.targetType === nodeType && l.targetId === fromId) {
      await createLink({
        sourceType: l.sourceType,
        sourceId: l.sourceId,
        targetType: nodeType,
        targetId: toId,
        relationType: l.relationType,
      });
    }
  }
}
```

> If `KnowledgeObjectType` is not exported from `lib/storage/knowledgeLinks.ts`, export it there (it is the union used by `createLink`). Verify the exact `getLinksFor` return field names (`sourceType`/`sourceId`/`targetType`/`targetId`/`relationType`) against that file and match them.

- [ ] **Step 5: Run test to verify it passes**

Run: `npx vitest run tests/storage/versioning.test.ts`
Expected: PASS.

- [ ] **Step 6: Full suite + typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all pass / 0 errors. (Existing tests must stay green — the new nullable columns default, so `createInsight`/`createPrinciple` are unaffected.)

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma lib/storage/versioning.ts tests/storage/versioning.test.ts
git commit -m "feat(versioning): schema version columns + filterCurrent/carryForwardEdges helper"
```

---

### Task 2: Insight repo — reviseInsight + updateInsightMeta

**Files:**

- Modify: `lib/storage/insights.ts`, `app/api/insights/[id]/route.ts`
- Test: `tests/storage/insightVersioning.test.ts`, update `tests/api/*` that PATCH insight content

**Interfaces:**

- Consumes: `filterCurrent`, `carryForwardEdges` (Task 1); `getInsight`, `include`, `tagConnect` (existing in `insights.ts`).
- Produces:
  - `reviseInsight(prevId: string, input: InsightInputT): Promise<Insight>` — throws if `prevId` missing; creates a new row with `version = prev.version + 1`, `previousVersionId = prevId`, the new scalar+tag content; then `await carryForwardEdges("INSIGHT", prevId, newRow.id)`; returns the new row (with `include`).
  - `updateInsightMeta(id: string, data: { confidenceScore?: number; confidenceReason?: string; status?: string; deprecatedAt?: Date; deprecatedReason?: string }): Promise<Insight>` — in-place lifecycle update, NO content/tag rewrite.
  - `listInsights` now returns current versions only (`filterCurrent`).
  - `updateInsight` (content-mutating) is REMOVED.

- [ ] **Step 1: Write the failing test**

Create `tests/storage/insightVersioning.test.ts`:

```ts
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createInsight,
  reviseInsight,
  updateInsightMeta,
  getInsight,
  listInsights,
} from "@/lib/storage/insights";
import { createLink, getLinksFor } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
});
afterAll(async () => prisma.$disconnect());

describe("insight versioning (AD-23)", () => {
  it("reviseInsight creates a new non-destructive version and carries edges forward", async () => {
    const v1 = await createInsight({
      title: "T",
      content: "original",
      source: "MANUAL",
      status: "DRAFT",
    });
    await createLink({
      sourceType: "INSIGHT",
      sourceId: v1.id,
      targetType: "PRINCIPLE",
      targetId: "p1",
      relationType: "SUPPORTS",
    });

    const v2 = await reviseInsight(v1.id, {
      title: "T",
      content: "revised",
      source: "MANUAL",
      status: "DRAFT",
    });

    expect(v2.id).not.toBe(v1.id);
    expect(v2.version).toBe(2);
    expect(v2.previousVersionId).toBe(v1.id);
    // prior version retained, unchanged content (non-destructive)
    const prior = await getInsight(v1.id);
    expect(prior?.content).toBe("original");
    // edges carried forward onto the new version
    expect(
      (await getLinksFor("INSIGHT", v2.id)).some(
        (l) => l.targetId === "p1" && l.relationType === "SUPPORTS",
      ),
    ).toBe(true);
  });

  it("listInsights returns only current versions", async () => {
    const v1 = await createInsight({
      title: "A",
      content: "a",
      source: "MANUAL",
      status: "DRAFT",
    });
    const v2 = await reviseInsight(v1.id, {
      title: "A",
      content: "a2",
      source: "MANUAL",
      status: "DRAFT",
    });
    const ids = (await listInsights()).map((i) => i.id);
    expect(ids).toContain(v2.id);
    expect(ids).not.toContain(v1.id);
  });

  it("updateInsightMeta changes lifecycle in place without a new version", async () => {
    const v1 = await createInsight({
      title: "T",
      content: "c",
      source: "MANUAL",
      status: "DRAFT",
    });
    const updated = await updateInsightMeta(v1.id, {
      confidenceScore: 80,
      status: "CONFIRMED",
    });
    expect(updated.id).toBe(v1.id);
    expect(updated.confidenceScore).toBe(80);
    expect(updated.status).toBe("CONFIRMED");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/insightVersioning.test.ts`
Expected: FAIL — `reviseInsight`/`updateInsightMeta` not exported.

- [ ] **Step 3: Implement repo functions**

In `lib/storage/insights.ts`: import `filterCurrent`, `carryForwardEdges` from `./versioning`. Add:

```ts
export async function reviseInsight(prevId: string, input: InsightInputT) {
  const prev = await prisma.investmentInsight.findUnique({
    where: { id: prevId },
  });
  if (!prev) throw new Error(`Cannot revise: insight ${prevId} not found`);
  const { tags, ...scalar } = input;
  const row = await prisma.investmentInsight.create({
    data: {
      ...scalar,
      version: prev.version + 1,
      previousVersionId: prevId,
      ...(tags !== undefined
        ? { tags: { connectOrCreate: tagConnect(tags) } }
        : {}),
    },
    include,
  });
  await carryForwardEdges("INSIGHT", prevId, row.id);
  return row;
}

export async function updateInsightMeta(
  id: string,
  data: {
    confidenceScore?: number;
    confidenceReason?: string;
    status?: string;
    deprecatedAt?: Date;
    deprecatedReason?: string;
  },
) {
  return prisma.investmentInsight.update({ where: { id }, data, include });
}
```

Change `listInsights` to wrap its result in `filterCurrent(...)` (await the query, then filter). Then **remove** the old `updateInsight` function.

- [ ] **Step 4: Update the insight [id] route (POST = revise, PATCH = meta)**

In `app/api/insights/[id]/route.ts`: import `reviseInsight`, `updateInsightMeta` (drop `updateInsight`). Add a `POST` (revise) mirroring the skill revise route — validate with `InsightInput` (full input), call `reviseInsight(id, parsed.data)`, return the new version. Change `PATCH` to validate a meta-only schema (`z.object({ confidenceScore, confidenceReason, status, deprecatedReason }).partial()` — construct from existing pieces; deprecatedAt is set server-side, not from the client) and call `updateInsightMeta`. Keep `GET`/`DELETE`.

- [ ] **Step 5: Update affected tests**

Find existing tests that PATCH insight _content_ (e.g. in `tests/api/routes.test.ts`): a content edit now goes through `POST` (revise) and returns a new version; a status/confidence edit stays `PATCH`. Update those assertions to the new contract (content edit → new id + version 2; meta edit → same id). Do not weaken coverage.

- [ ] **Step 6: Run tests + typecheck + build**

Run: `npx vitest run && npx tsc --noEmit && npx next build`
Expected: all pass / 0 errors / clean.

- [ ] **Step 7: Commit**

```bash
git add lib/storage/insights.ts "app/api/insights/[id]/route.ts" tests/storage/insightVersioning.test.ts tests/api
git commit -m "feat(versioning): non-destructive reviseInsight + updateInsightMeta + route split"
```

---

### Task 3: Principle repo — revisePrinciple + updatePrincipleMeta + routes

**Files:**

- Modify: `lib/storage/principles.ts`, `app/api/principles/[id]/route.ts`
- Test: `tests/storage/principleVersioning.test.ts`

**Interfaces:**

- Consumes: `filterCurrent`, `carryForwardEdges` (Task 1).
- Produces:
  - `revisePrinciple(prevId: string, input: PrincipleInputT): Promise<Principle>` — same shape as `reviseInsight` (no tags on principle; carry forward via `carryForwardEdges("PRINCIPLE", prevId, newId)`).
  - `updatePrincipleMeta(id, { confidenceScore?, confidenceReason?, status?, deprecatedAt?, deprecatedReason? })` — in-place lifecycle.
  - `listPrinciples` returns current only.
  - `updatePrinciple` (content-mutating) REMOVED.
  - Route: `POST /api/principles/[id]` = revise; `PATCH /api/principles/[id]` = meta (both new — the route was GET-only).

- [ ] **Step 1: Write the failing test**

Create `tests/storage/principleVersioning.test.ts` mirroring the insight versioning test (revise → new version + edges carried forward + prior retained; `listPrinciples` current-only; `updatePrincipleMeta` in place). Use `createPrinciple({ title, content, status, ... })` per the existing `PrincipleInput` shape (read `lib/types.ts` for the exact required fields).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/principleVersioning.test.ts`
Expected: FAIL — functions not exported.

- [ ] **Step 3: Implement repo functions**

In `lib/storage/principles.ts`: add `revisePrinciple` and `updatePrincipleMeta` (mirror Task 2 exactly, minus tags; principle has no `include` — use plain create/update). Wrap `listPrinciples` result in `filterCurrent`. Remove `updatePrinciple`.

- [ ] **Step 4: Add revise + meta routes**

In `app/api/principles/[id]/route.ts`: add `POST` (revise, validate with `PrincipleInput`, call `revisePrinciple`) and `PATCH` (meta-only partial schema, call `updatePrincipleMeta`). Keep the existing `GET`. Mirror the insight route's shapes and error envelopes.

- [ ] **Step 5: Run tests + typecheck + build**

Run: `npx vitest run && npx tsc --noEmit && npx next build`
Expected: all pass / 0 errors / clean.

- [ ] **Step 6: Commit**

```bash
git add lib/storage/principles.ts "app/api/principles/[id]/route.ts" tests/storage/principleVersioning.test.ts
git commit -m "feat(versioning): non-destructive revisePrinciple + updatePrincipleMeta + routes"
```

---

### Task 4: Skill — generalize edge carry-forward + current-only list

**Files:**

- Modify: `lib/storage/skills.ts`
- Test: update `tests/storage/reviseSkillEdges.test.ts`; add a non-ACTION carry-forward case

**Interfaces:**

- Consumes: `filterCurrent`, `carryForwardEdges` (Task 1).
- Produces: `reviseSkill` carries forward ALL incident edges (not just `SKILL RELATED_TO ACTION`) via `carryForwardEdges("SKILL", prevId, newSkill.id)`; `listSkills` returns current only.

- [ ] **Step 1: Update the test first**

`tests/storage/reviseSkillEdges.test.ts` currently asserts ACTION edges carry forward. Add an assertion that a NON-action edge also carries forward (e.g. a `SKILL IMPLEMENTS PRINCIPLE` or an incoming edge), proving the generalization. Keep the existing ACTION assertions (they must still pass). Add a `listSkills` current-only assertion (revise → old version absent, new present).

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/reviseSkillEdges.test.ts`
Expected: FAIL on the new non-ACTION / current-only assertions (old code only copies ACTION edges).

- [ ] **Step 3: Implement**

In `lib/storage/skills.ts`: replace the hand-rolled `getLinksFor` + ACTION-filter + loop block in `reviseSkill` with a single `await carryForwardEdges("SKILL", prevId, newSkill.id);` (import from `./versioning`). Wrap `listSkills` result in `filterCurrent` (import from `./versioning`). Leave `updateSkillMeta` as-is (already the meta path).

- [ ] **Step 4: Run tests + typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all pass / 0 errors. (Watch: some dashboard/skill-list tests may assume old versions appear — update them here if `listSkills` now hides superseded.)

- [ ] **Step 5: Commit**

```bash
git add lib/storage/skills.ts tests/storage/reviseSkillEdges.test.ts tests/storage tests/dashboard.test.ts
git commit -m "refactor(versioning): reviseSkill carries all edges forward; listSkills current-only"
```

---

### Task 5: applyKnowledgeUpdate — route content ops to revise*, lifecycle ops to update*Meta

**Files:**

- Modify: `lib/storage/knowledgeUpdates.ts`
- Test: update `tests/storage/applyKnowledgeUpdate.test.ts`

**Interfaces:**

- Consumes: `reviseInsight`/`updateInsightMeta` (Task 2), `revisePrinciple`/`updatePrincipleMeta` (Task 3), `updateSkillMeta` (existing).
- Produces: `applyKnowledgeUpdate` — `APPEND`/`REVISE` create a new version via `revise*`; `CONFIRM`/`DEPRECATE` mutate in place via `update*Meta`. The provenance edge (AD-20) is added on the RESULTING current node.

- [ ] **Step 1: Update the test first**

In `tests/storage/applyKnowledgeUpdate.test.ts`: a `REVISE` on an insight now produces a NEW version (assert a new id + `version === 2` + prior content retained), not an in-place content change. An `APPEND` produces a new version whose content is `old + "\n\n" + proposedChange`. `CONFIRM`/`DEPRECATE` stay in place (same id). The AD-20 provenance edge is attached to the resulting node (for content ops, the NEW version id). Update assertions accordingly; keep the illegal-op guard tests.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/applyKnowledgeUpdate.test.ts`
Expected: FAIL — apply still calls the removed `updateInsight`/`updatePrinciple` (compile/callsite error) and asserts in-place content.

- [ ] **Step 3: Implement**

In `lib/storage/knowledgeUpdates.ts`: replace the imports (`updateInsight`→`reviseInsight`+`updateInsightMeta`; `updatePrinciple`→`revisePrinciple`+`updatePrincipleMeta`). In the apply body:

- For `APPEND`/`REVISE` on INSIGHT/PRINCIPLE: build the full input (fetch current via `getInsight`/`getPrinciple`, apply the content change to a copy of its input fields — APPEND: `content = target.content + "\n\n" + proposedChange`; REVISE: `content = proposedChange`), re-validate with the entity Zod (`InsightInput`/`PrincipleInput`), then call `reviseInsight`/`revisePrinciple`. Capture the NEW node id for the provenance edge.
- For `CONFIRM`: `update*Meta` (advance status / raise confidenceScore) — same id.
- For `DEPRECATE`: `update*Meta({ status: "DEPRECATED", deprecatedAt: now, deprecatedReason: ... })` for Insight/Principle; `updateSkillMeta`/`updateMistakePattern` for Skill/Pattern (unchanged) — same id.
- Then add the provenance edge via `createLink` (AD-20) with `target = the resulting current node id` (new version for content ops; same id for lifecycle ops). Preserve the existing try/catch + non-transactional documentation comment.

- [ ] **Step 4: Run tests + typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all pass / 0 errors.

- [ ] **Step 5: Commit**

```bash
git add lib/storage/knowledgeUpdates.ts tests/storage/applyKnowledgeUpdate.test.ts
git commit -m "feat(versioning): apply routes content ops to revise, lifecycle ops to meta (AD-18 amended)"
```

---

### Task 6: Readers exclude superseded (retrieval, search, dashboard) via the shared helper

**Files:**

- Modify: `lib/memory.ts`, `lib/search/index.ts`, `lib/dashboard.ts`
- Test: update/add `tests/memory/*`, `tests/search/*`, `tests/dashboard*.ts` as they exist

**Interfaces:**

- Consumes: `filterCurrent` (Task 1).
- Produces: every retrieval/search/dashboard reader excludes superseded versions of Insight/Principle/Skill, in addition to deprecated. Dashboard's inline "superseded skills" logic is replaced by `filterCurrent`.

- [ ] **Step 1: Write/adjust the failing test**

Add a retrieval test: seed an insight v1, revise to v2 (both non-deprecated), run `retrieveRelevantMemory`/`graphAugmentedKnowledge` with a query matching both — assert only v2 (current) is returned, never v1. Add a dashboard test: a superseded insight/principle does not appear in its recent list. Add a `findRelatedInsights` test: superseded versions excluded from distill context.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory tests/search tests/dashboard.test.ts tests/dashboard.insights.test.ts`
Expected: FAIL — superseded versions still surface.

- [ ] **Step 3: Implement**

- `lib/memory.ts`: `graphAugmentedKnowledge` already fetches full lists and filters `!isDeprecated(r)` for insights/principles/skills (lines ~124/130/136). Apply `filterCurrent(...)` to the insight/principle/skill lists BEFORE (or alongside) the deprecated filter — so the retrievable predicate is `isCurrent AND !isDeprecated`. Do NOT filter patterns (unversioned). Keep the ranking/tie-break unchanged.
- `lib/search/index.ts`: in `findRelatedInsights` and `findRelatedPrinciples` (and any skill/pattern finder), apply `filterCurrent` to the candidate set of the versioned types before keyword ranking. (Read the functions first; mirror however they currently fetch candidates.)
- `lib/dashboard.ts`: replace the inline superseded-skill computation (lines ~89–100) with `filterCurrent` over the skills; apply `filterCurrent` to insights/principles wherever the dashboard surfaces recent knowledge of those types.

- [ ] **Step 4: Run tests + typecheck + build**

Run: `npx vitest run && npx tsc --noEmit && npx next build`
Expected: all pass / 0 errors / clean.

- [ ] **Step 5: Commit**

```bash
git add lib/memory.ts lib/search/index.ts lib/dashboard.ts tests
git commit -m "feat(versioning): exclude superseded versions from retrieval, search, dashboard (AD-21 amended)"
```

---

### Task 7: UI — version history + content-edit-creates-version on insight & principle pages

**Files:**

- Modify: `app/insights/[id]/page.tsx`, `app/principles/[id]/page.tsx`
- Test: `tests/ui/insightVersionHistory.test.tsx`, `tests/ui/principleVersionHistory.test.tsx`

**Interfaces:**

- Consumes: the revise (`POST`) and meta (`PATCH`) routes from Tasks 2/3; `KnowledgeNeighborhood` (already mounted).
- Produces: both detail pages show a version chain (previous version link + "superseded by" newer versions), mirroring `app/skills/[id]/page.tsx`; a content edit submits to `POST` (creating a new version) and navigates to it; a lifecycle change (status/confidence/deprecate) uses `PATCH`.

- [ ] **Step 1: Write the failing test**

Create `tests/ui/insightVersionHistory.test.tsx` (mirror `app/skills/[id]/page.tsx`'s version-chain test approach): mock `GET /api/insights/[id]` returning an insight with `previousVersionId` set and a `GET /api/insights` list containing a newer version whose `previousVersionId` is this id; assert the page renders the "previous version" link and the "superseded by (v2)" link. Add a principle equivalent. (Harness-appropriate per the UI-phase convention; URL-matched fetch stubs.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui/insightVersionHistory.test.tsx tests/ui/principleVersionHistory.test.tsx`
Expected: FAIL — pages don't render a version chain.

- [ ] **Step 3: Implement (mirror the skill detail page)**

Read `app/skills/[id]/page.tsx` for the exact version-chain pattern (it computes `newerVersions` by fetching the list and filtering `s.previousVersionId === id`, and renders "Previous version" + "Superseded by (vN)" links). Replicate that block on the insight and principle detail pages. Route the content-edit save to `POST` (revise) — on success, navigate to the returned new version id; route status/confidence/deprecate controls to `PATCH` (meta). If a page has no edit UI yet (principle), add a minimal content-edit that POSTs a revision, consistent with the insight page.

- [ ] **Step 4: Run tests + typecheck + build**

Run: `npx vitest run && npx tsc --noEmit && npx next build`
Expected: all pass / 0 errors / clean.

- [ ] **Step 5: Commit**

```bash
git add "app/insights/[id]/page.tsx" "app/principles/[id]/page.tsx" tests/ui/insightVersionHistory.test.tsx tests/ui/principleVersionHistory.test.tsx
git commit -m "feat(versioning): version-history chain + revise-on-edit for insight & principle pages"
```

---

## Self-Review

**Spec coverage (AD-23 + amendments):**

- Non-destructive REVISE, uniform across all three → Tasks 2/3/4 (reviseInsight/revisePrinciple/reviseSkill all via the same helper). ✓
- Implicit "current = no successor" via ONE shared helper used by all readers of all three types → `filterCurrent` (Task 1) applied in lists (2/3/4), retrieval/search/dashboard (6). ✓
- `revise*`/`update*Meta` split; no content-mutation path remains → `updateInsight`/`updatePrinciple` removed (2/3); apply rewired (5). ✓
- Edge carry-forward (all edges, all types) via createLink; prior edges remain → `carryForwardEdges` (1), used by 2/3/4. ✓
- Lineage scalar not graph edge → no KnowledgeLink version edge created anywhere; ego-graph untouched. ✓
- AD-18 amended (APPEND/REVISE→version; CONFIRM/DEPRECATE→meta) → Task 5. ✓
- AD-21 amended (exclude superseded where deprecated is excluded) → Task 6. ✓
- Version history shown only on detail pages → Task 7. ✓
- No new dep; Skill schema untouched; no backfill; DecisionCheck/MistakePattern out of scope → Global Constraints, honored per task. ✓

**Placeholder scan:** none — each step names exact files, code, and the read-first sources (skill page, existing finders) where a shape must be matched.

**Type consistency:** `filterCurrent<T extends Versioned>` and `carryForwardEdges(KnowledgeObjectType, from, to)` defined in Task 1 and consumed with those exact signatures in Tasks 2–6. `revise*(prevId, input)` and `update*Meta(id, metaObj)` are named identically across insight/principle; skill keeps its existing `reviseSkill`/`updateSkillMeta`.

---

## Out of Scope (later)

- Cross-version **edge prune** (edges accumulate across versions — AD-23 known trade-off).
- Two-version **content diff** view and version **rollback**.
- An explicit `supersededById` marker (implicit "no successor" chosen — AD-23).
- Versioning MistakePattern or DecisionCheck; transactional apply; two-node MERGE (all still deferred).
