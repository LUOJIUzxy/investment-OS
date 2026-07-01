# Phase 3: Continuous Updating (KnowledgeUpdateProposal flow) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Activate continuous updating — distillation searches existing knowledge, proposes in-place updates (APPEND/REVISE/CONFIRM/DEPRECATE) to existing Insights/Principles beside new candidates, and the user applies accepted ones with entity-Zod re-validation + an additive provenance edge.

**Architecture:** Ephemeral proposals (no new table/FSM) carried by the existing `updatesToExistingKnowledge` contract; applied in place through the target entity's repo; provenance recorded as an additive `KnowledgeLink` edge via `createLink`. Deprecation marks (never deletes). Smallest AD-consistent path: **ephemeral + in-place + MERGE-as-dedup + additive provenance edges.**

**Tech Stack:** Next.js (App Router route handlers + client components), TypeScript, Prisma (SQLite dev), Zod, Vitest.

## Global Constraints

- **Branch base: the Phase 2 branch.** Phase 3 depends on Phase 2's `KnowledgeLink`/`createLink`/`LEGAL_EDGES`/dual-write (PR #7, not yet merged). Cut the working branch from `feat/investment-os-v1.2-phase2-knowledge-link` (HEAD `22fa1eb`). It stacks on PR #7.
- **Binding ADs (spine):** AD-18 (ephemeral proposals, in-place apply, Zod re-validation, no `KnowledgeUpdateProposal` table/FSM/queue, MERGE-as-dedup, `confidenceScore` 0–100), AD-19 (search-before-propose via AD-10 `findRelated*`), AD-20 (DEPRECATE marks not deletes; apply adds only provenance edges).
- **No new persisted proposal entity, no status machine, no review-later queue, no version snapshots, no two-existing-node merge, no edge deletion/rewrite** (Phase 3 non-goals).
- **All KnowledgeLink writes go through `createLink`** (AD-16) — provenance edges included.
- **Provenance edge mapping (AD-20):** `APPEND`/`REVISE` → `UPDATES`, `CONFIRM` → `CONFIRMS`, `DEPRECATE` → `DEPRECATES`; **source = the distilled `CONVERSATION`**, target = the mutated node. Requires adding `DEPRECATES` to `KNOWLEDGE_RELATION_TYPES` and the `CONVERSATION {UPDATES|CONFIRMS|DEPRECATES} {INSIGHT|PRINCIPLE|SKILL|MISTAKE_PATTERN}` triples to `LEGAL_EDGES` (enum-const edits, no schema change).
- **DEPRECATE fields (AD-20):** add `deprecatedAt DateTime?` + `deprecatedReason String?` to `InvestmentInsight`, `InvestmentPrinciple`, `InvestmentSkill`, `MistakePattern`. Insight/Principle DEPRECATE ALSO sets `status = "DEPRECATED"` (existing enum); Skill/MistakePattern (no status enum) use `deprecatedAt != null` as the deprecated marker.
- **Apply operation support (Phase 3):** APPEND/REVISE apply to content-shaped targets **Insight, Principle**; CONFIRM/DEPRECATE apply to **all four** knowledge types. An unsupported `(targetType, updateType)` pair (e.g. `APPEND` on a `SKILL`) returns HTTP 400 from the apply endpoint.
- **`confidence` vs `confidenceScore`:** the proposal + all knowledge confidence is `confidenceScore` (0–100, AD-13). Never `confidence`.
- **`REVISE` is destructive** of prior content (no history until Phase 4) — this is an accepted consequence of in-place apply.
- Schema via `npx prisma db push && npx prisma generate` (SQLite dev), no migration file.
- Test runner: `npx vitest run <path>`. Tests reset tables with `prisma.<model>.deleteMany()` in `beforeEach`, `prisma.$disconnect()` in `afterAll`. Verify each UI-touching task with `npx vitest run && npx tsc --noEmit` (and `npx next build` on Task 5).
- Commit after each task with a Conventional-Commits message.

---

## File Structure

- `lib/ai/provider.ts` — **modify**: extend `UpdateSuggestion` (`+targetTitle?`, `+confidenceScore?`), `DistillResultSchema.updatesToExistingKnowledge`, `DistillContext` (`+relatedPrinciples?`).
- `lib/types.ts` — **modify**: `+DEPRECATES` in `KNOWLEDGE_RELATION_TYPES`; `+12` provenance triples in `LEGAL_EDGES`; `+deprecatedAt`/`deprecatedReason` in `InsightInput`/`PrincipleInput`; `+KnowledgeUpdateInput` Zod.
- `prisma/schema.prisma` — **modify**: `+deprecatedAt`/`deprecatedReason` on the 4 knowledge models.
- `lib/search/index.ts` — **modify**: `+findRelatedPrinciples`.
- `app/api/distill/route.ts` — **modify**: search principles, pass `relatedPrinciples`.
- `lib/prompts/distill.ts` — **modify**: include related knowledge + instruct update proposals.
- `lib/ai/fallback.ts` — **modify**: near-duplicate → `APPEND` proposal.
- `lib/storage/principles.ts` — **modify**: `+updatePrinciple` (dual-write).
- `lib/storage/skills.ts` — **modify**: `+updateSkillMeta`.
- `lib/storage/patterns.ts` — **create**: `getMistakePattern`, `updateMistakePattern`.
- `lib/storage/knowledgeUpdates.ts` — **create**: `applyKnowledgeUpdate`.
- `app/api/knowledge-updates/route.ts` — **create**: `POST`.
- `app/discuss/DistillPanel.tsx` — **modify**: actionable update proposals (accept/edit/reject).
- `app/insights/[id]/page.tsx` — **modify**: deemphasize a DEPRECATED insight.
- Tests: `tests/ai/updateProposalContract.test.ts`, `tests/search/relatedPrinciples.test.ts`, `tests/ai/fallbackUpdate.test.ts`, `tests/storage/applyKnowledgeUpdate.test.ts`, `tests/api/knowledgeUpdates.test.ts`.

---

### Task 1: Contract + relation enum + LEGAL_EDGES + DEPRECATE fields

**Files:**

- Modify: `lib/ai/provider.ts` (`UpdateSuggestion`, `DistillResultSchema`, `DistillContext`)
- Modify: `lib/types.ts` (`KNOWLEDGE_RELATION_TYPES`, `LEGAL_EDGES`, `InsightInput`, `PrincipleInput`, `KnowledgeUpdateInput`)
- Modify: `prisma/schema.prisma`
- Test: `tests/ai/updateProposalContract.test.ts`

**Interfaces:**

- Produces:
  - `UpdateSuggestion` gains optional `targetTitle?: string` and `confidenceScore?: number`.
  - `DistillContext` gains `relatedPrinciples?: { id: string; title: string; content: string }[]`.
  - `KNOWLEDGE_RELATION_TYPES` includes `"DEPRECATES"`; `LEGAL_EDGES` includes the 12 `CONVERSATION {UPDATES|CONFIRMS|DEPRECATES} {INSIGHT|PRINCIPLE|SKILL|MISTAKE_PATTERN}` triples.
  - `deprecatedAt`/`deprecatedReason` columns on the 4 knowledge models + optional in `InsightInput`/`PrincipleInput`.
  - `KnowledgeUpdateInput` Zod: `{ targetType: KnowledgeObjectType-subset, targetId, updateType: APPEND|REVISE|CONFIRM|DEPRECATE, proposedChange, confidenceScore?, conversationId, reason? }`.

- [ ] **Step 1: Write the failing test**

Create `tests/ai/updateProposalContract.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { DistillResultSchema } from "@/lib/ai/provider";
import { createLink } from "@/lib/storage/knowledgeLinks";

const base = {
  conversationSummary: "s",
  insights: [],
  skills: [],
  journals: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  suggestedLinks: [],
};

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("Phase 3 contract", () => {
  it("DistillResultSchema accepts an update with confidenceScore + targetTitle", () => {
    const parsed = DistillResultSchema.parse({
      ...base,
      updatesToExistingKnowledge: [
        {
          targetType: "INSIGHT",
          targetId: "i1",
          targetTitle: "Protect compounding",
          updateType: "APPEND",
          proposedChange: "speculation interrupts it",
          reason: "extends the existing insight",
          confidenceScore: 72,
        },
      ],
    });
    expect(parsed.updatesToExistingKnowledge[0].confidenceScore).toBe(72);
    expect(parsed.updatesToExistingKnowledge[0].targetTitle).toBe(
      "Protect compounding",
    );
  });

  it("still accepts an update WITHOUT the new optional fields (back-compat)", () => {
    const parsed = DistillResultSchema.parse({
      ...base,
      updatesToExistingKnowledge: [
        {
          targetType: "SKILL",
          targetId: "s1",
          updateType: "CONFIRM",
          proposedChange: "x",
          reason: "y",
        },
      ],
    });
    expect(
      parsed.updatesToExistingKnowledge[0].confidenceScore,
    ).toBeUndefined();
  });

  it("CONVERSATION DEPRECATES INSIGHT is a legal edge", async () => {
    const link = await createLink({
      sourceType: "CONVERSATION",
      sourceId: "c1",
      targetType: "INSIGHT",
      targetId: "i1",
      relationType: "DEPRECATES",
    });
    expect(link.relationType).toBe("DEPRECATES");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ai/updateProposalContract.test.ts`
Expected: FAIL — `targetTitle`/`confidenceScore` stripped by the schema; `DEPRECATES` not a legal edge (and `relationType: "DEPRECATES"` fails `KnowledgeLinkInput`'s enum).

- [ ] **Step 3: Extend the contract in `lib/ai/provider.ts`**

In the `UpdateSuggestion` interface add the two optional fields:

```typescript
export interface UpdateSuggestion {
  targetType: "INSIGHT" | "SKILL" | "PRINCIPLE" | "MISTAKE_PATTERN";
  targetId: string;
  updateType: "APPEND" | "REVISE" | "DEPRECATE" | "CONFIRM";
  proposedChange: string;
  reason: string;
  targetTitle?: string;
  confidenceScore?: number;
}
```

In `DistillResultSchema`, the `updatesToExistingKnowledge` array object gains the two optional fields:

```typescript
  updatesToExistingKnowledge: z.array(
    z.object({
      targetType: z.enum(["INSIGHT", "SKILL", "PRINCIPLE", "MISTAKE_PATTERN"]),
      targetId: z.string(),
      updateType: z.enum(["APPEND", "REVISE", "DEPRECATE", "CONFIRM"]),
      proposedChange: z.string(),
      reason: z.string(),
      targetTitle: z.string().optional(),
      confidenceScore: z.number().int().min(0).max(100).optional(),
    }),
  ),
```

In `DistillContext` add `relatedPrinciples`:

```typescript
export interface DistillContext {
  relatedInsights: { id: string; title: string; content: string }[];
  relatedPrinciples?: { id: string; title: string; content: string }[];
  relatedActions?: ScoredAction[];
  relatedReviews?: { id: string; [key: string]: unknown }[];
  relatedSkills?: ScoredSkill[];
  relatedPatterns?: { id: string; key: string; name: string }[];
}
```

- [ ] **Step 4: Extend enums + Zod in `lib/types.ts`**

Add `"DEPRECATES"` to `KNOWLEDGE_RELATION_TYPES` (append before `"RELATED_TO"` or at the end — order is irrelevant):

```typescript
export const KNOWLEDGE_RELATION_TYPES = [
  "PRODUCED",
  "SUPPORTS",
  "CONTRADICTS",
  "IMPLEMENTS",
  "VIOLATES",
  "CONFIRMS",
  "UPDATES",
  "SUPERSEDES",
  "DEPRECATES",
  "RELATED_TO",
  "DERIVED_FROM",
  "MENTIONS",
] as const;
```

Append the 12 provenance triples to `LEGAL_EDGES`:

```typescript
export const LEGAL_EDGES = [
  "CONVERSATION PRODUCED INSIGHT",
  "INSIGHT SUPPORTS PRINCIPLE",
  "SKILL IMPLEMENTS PRINCIPLE",
  "ACTION VIOLATES SKILL",
  "REVIEW CONFIRMS MISTAKE_PATTERN",
  // Phase 3 provenance (AD-20): a distilled conversation updates/confirms/deprecates a knowledge node
  "CONVERSATION UPDATES INSIGHT",
  "CONVERSATION UPDATES PRINCIPLE",
  "CONVERSATION UPDATES SKILL",
  "CONVERSATION UPDATES MISTAKE_PATTERN",
  "CONVERSATION CONFIRMS INSIGHT",
  "CONVERSATION CONFIRMS PRINCIPLE",
  "CONVERSATION CONFIRMS SKILL",
  "CONVERSATION CONFIRMS MISTAKE_PATTERN",
  "CONVERSATION DEPRECATES INSIGHT",
  "CONVERSATION DEPRECATES PRINCIPLE",
  "CONVERSATION DEPRECATES SKILL",
  "CONVERSATION DEPRECATES MISTAKE_PATTERN",
] as const;
```

Add `deprecatedAt`/`deprecatedReason` to `InsightInput` and `PrincipleInput` (after `confidenceReason`):

```typescript
  deprecatedAt: z.coerce.date().optional(),
  deprecatedReason: z.string().optional(),
```

Add the apply-endpoint input schema (near the KnowledgeLink types):

```typescript
export const KnowledgeUpdateInput = z.object({
  targetType: z.enum(["INSIGHT", "PRINCIPLE", "SKILL", "MISTAKE_PATTERN"]),
  targetId: z.string().min(1),
  updateType: z.enum(["APPEND", "REVISE", "CONFIRM", "DEPRECATE"]),
  proposedChange: z.string().min(1),
  reason: z.string().optional(),
  confidenceScore: z.number().int().min(0).max(100).optional(),
  conversationId: z.string().min(1), // provenance edge source
});
export type KnowledgeUpdateInputT = z.infer<typeof KnowledgeUpdateInput>;
```

- [ ] **Step 5: Add the schema columns**

In `prisma/schema.prisma`, add to `InvestmentInsight`, `InvestmentPrinciple`, `InvestmentSkill`, and `MistakePattern` (before `createdAt`):

```prisma
  deprecatedAt     DateTime?
  deprecatedReason String?
```

- [ ] **Step 6: Push schema and regenerate**

Run: `npx prisma db push && npx prisma generate`
Expected: "Your database is now in sync with your Prisma schema".

- [ ] **Step 7: Run test to verify it passes**

Run: `npx vitest run tests/ai/updateProposalContract.test.ts`
Expected: PASS (all three).

- [ ] **Step 8: Full suite + typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all PASS, 0 type errors.

- [ ] **Step 9: Commit**

```bash
git add lib/ai/provider.ts lib/types.ts prisma/schema.prisma tests/ai/updateProposalContract.test.ts
git commit -m "feat: Phase 3 contract — update-proposal fields, DEPRECATES edge, deprecate columns"
```

---

### Task 2: Search existing Principles + wire distill context

**Files:**

- Modify: `lib/search/index.ts` (add `findRelatedPrinciples`)
- Modify: `app/api/distill/route.ts` (search principles, pass `relatedPrinciples`)
- Test: `tests/search/relatedPrinciples.test.ts`

**Interfaces:**

- Consumes: the existing `tokenize`/`keywordScore` internals + `SearchSeed`/`RelatedInsight` patterns in `lib/search/index.ts`.
- Produces: `findRelatedPrinciples(seed: SearchSeed, limit?: number): Promise<{ id: string; title: string; content: string }[]>` (mirrors `findRelatedInsights`). The distill route passes `relatedPrinciples` in `DistillContext`.

- [ ] **Step 1: Write the failing test**

Create `tests/search/relatedPrinciples.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createPrinciple } from "@/lib/storage/principles";
import { findRelatedPrinciples } from "@/lib/search";

beforeEach(async () => {
  await prisma.investmentPrinciple.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("findRelatedPrinciples", () => {
  it("returns keyword-overlapping principles, excludes unrelated", async () => {
    await createPrinciple({
      title: "Protect the compounding process",
      content: "A speculative bet can interrupt compounding.",
      status: "CONFIRMED",
    });
    await createPrinciple({
      title: "Keep a cash buffer",
      content: "Dry powder avoids forced selling.",
      status: "DRAFT",
    });
    const related = await findRelatedPrinciples({
      q: "speculative bet interrupts compounding",
    });
    expect(related.map((p) => p.title)).toContain(
      "Protect the compounding process",
    );
    expect(related.map((p) => p.title)).not.toContain("Keep a cash buffer");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/search/relatedPrinciples.test.ts`
Expected: FAIL — `findRelatedPrinciples` is not exported.

- [ ] **Step 3: Add `findRelatedPrinciples`**

In `lib/search/index.ts`, after `findRelatedInsights`, add (it reuses the module-local `tokenize`/`keywordScore` used by `findRelatedInsights`):

```typescript
export async function findRelatedPrinciples(
  seed: SearchSeed,
  limit = 5,
): Promise<{ id: string; title: string; content: string }[]> {
  const rows = await prisma.investmentPrinciple.findMany({
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
  const tokens = tokenize(seed.q);
  return rows
    .map((p) => ({
      p,
      score: tokens.length ? keywordScore(tokens, p.title, p.content) : 0,
    }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => ({ id: s.p.id, title: s.p.title, content: s.p.content }));
}
```

> `tokenize`, `keywordScore`, and `SearchSeed` already exist in this file (used by `findRelatedInsights`). If `keywordScore`'s signature differs, match how `findRelatedInsights` calls it.

- [ ] **Step 4: Wire it into the distill route**

In `app/api/distill/route.ts`, add the import and search:

```typescript
import { findRelatedInsights, findRelatedPrinciples } from "@/lib/search";
```

Replace the context construction (the `relatedInsights` line + the `distillConversation` call):

```typescript
const [relatedInsights, relatedPrinciples] = await Promise.all([
  findRelatedInsights({ q: seedText }),
  findRelatedPrinciples({ q: seedText }),
]);

const result = await getProvider().distillConversation(conversation, {
  relatedInsights,
  relatedPrinciples,
});
```

- [ ] **Step 5: Run test + full suite**

Run: `npx vitest run tests/search/relatedPrinciples.test.ts && npx vitest run`
Expected: all PASS (the existing distill route test still passes — the context shape only gained an optional field).

- [ ] **Step 6: Commit**

```bash
git add lib/search/index.ts app/api/distill/route.ts tests/search/relatedPrinciples.test.ts
git commit -m "feat: search existing principles + pass relatedPrinciples to distillation (AD-19)"
```

---

### Task 3: Provider create-vs-update behavior

**Files:**

- Modify: `lib/prompts/distill.ts` (include related knowledge + instruct update proposals)
- Modify: `lib/ai/fallback.ts` (near-duplicate → `APPEND` proposal)
- Test: `tests/ai/fallbackUpdate.test.ts`

**Interfaces:**

- Consumes: `DistillContext` (with `relatedInsights`/`relatedPrinciples`), `UpdateSuggestion` (Task 1).
- Produces: `FallbackProvider.distillConversation` emits an `APPEND` `UpdateSuggestion` (with `targetId` = the matched existing insight, `confidenceScore` heuristic) for a message that near-duplicates an existing related insight, instead of dropping it; novel messages still become new insights. The Anthropic distill prompt lists the related knowledge (ids + titles + content) and instructs proposing updates over duplicating.

- [ ] **Step 1: Write the failing test**

Create `tests/ai/fallbackUpdate.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { FallbackProvider } from "@/lib/ai/fallback";

const fp = new FallbackProvider();

describe("FallbackProvider proposes updates for near-duplicates", () => {
  it("emits an APPEND update for a message matching an existing insight", async () => {
    const conversation = {
      id: "c1",
      title: "t",
      messages: [
        {
          role: "USER",
          content:
            "Protect the compounding process — one speculative bet resets it and undoes years of discipline.",
        },
      ],
    };
    const existing = {
      id: "insight-1",
      title: "Protect the compounding process",
      content: "Discipline sustains compounding.",
    };
    const result = await fp.distillConversation(conversation, {
      relatedInsights: [existing],
    });
    const update = result.updatesToExistingKnowledge.find(
      (u) => u.targetId === "insight-1",
    );
    expect(update).toBeDefined();
    expect(update?.updateType).toBe("APPEND");
    expect(update?.targetType).toBe("INSIGHT");
    // near-duplicate is folded into the update, NOT emitted as a new insight
    expect(
      result.insights.some((i) =>
        i.title.toLowerCase().includes("protect the compounding"),
      ),
    ).toBe(false);
  });

  it("still creates a new insight for novel content", async () => {
    const conversation = {
      id: "c2",
      title: "t",
      messages: [
        {
          role: "USER",
          content:
            "I realized position sizing should scale down as conviction falls, not up, to bound regret.",
        },
      ],
    };
    const result = await fp.distillConversation(conversation, {
      relatedInsights: [],
    });
    expect(result.insights.length).toBeGreaterThan(0);
    expect(result.updatesToExistingKnowledge.length).toBe(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ai/fallbackUpdate.test.ts`
Expected: FAIL — the current fallback drops near-duplicates (`continue`) and never emits an update, so `update` is `undefined`.

- [ ] **Step 3: Update `FallbackProvider.distillConversation` in `lib/ai/fallback.ts`**

The current loop builds `insights`, deduping against `existingKeys` (a `titleKey` set) with `continue`. Replace that with **token-overlap** near-duplicate detection against the (already keyword-relevant) `relatedInsights`, emitting an `APPEND` update instead of silently skipping. `titleKey`-prefix matching is too brittle to catch a real near-duplicate — a shared-token count is what "near-duplicate" needs.

First add two module-local helpers near the other helpers (`truncate`/`firstSentence`/`titleKey`) at the bottom of `lib/ai/fallback.ts`:

```typescript
/** Lowercase content tokens (len > 2), for near-duplicate overlap scoring. */
function tokenizeText(s: string): string[] {
  return s
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2);
}
/** Count of shared distinct tokens between a token list and a text. */
function overlapCount(tokens: string[], text: string): number {
  const hay = new Set(tokenizeText(text));
  const seen = new Set<string>();
  let n = 0;
  for (const t of tokens) {
    if (!seen.has(t) && hay.has(t)) {
      n++;
      seen.add(t);
    }
  }
  return n;
}
```

Then rewrite the dedup loop (keep the `< 80` substance guard and the `>= 3` insight cap):

```typescript
const NEAR_DUP_TOKENS = 3; // shared distinct tokens ⇒ treat as the same idea

const insights: InsightDraft[] = [];
const updates: UpdateSuggestion[] = [];
for (const message of userMessages) {
  if (message.length < 80) continue; // substance only (FR-15)
  const msgTokens = tokenizeText(message);
  const match = existingContext.relatedInsights.find(
    (i) =>
      overlapCount(msgTokens, `${i.title} ${i.content}`) >= NEAR_DUP_TOKENS,
  );
  if (match) {
    // Near-duplicate of an existing insight → propose folding it in (AD-18 MERGE-as-dedup),
    // rather than creating a duplicate object.
    if (!updates.some((u) => u.targetId === match.id)) {
      updates.push({
        targetType: "INSIGHT",
        targetId: match.id,
        targetTitle: match.title,
        updateType: "APPEND",
        proposedChange: message,
        reason:
          "New reflection closely matches this existing insight; fold it in rather than duplicate.",
        confidenceScore: 55, // deterministic mid-confidence for a keyword-overlap match
      });
    }
    continue;
  }
  const title = firstSentence(message);
  const key = titleKey(title);
  if (insights.some((i) => titleKey(i.title) === key)) continue;
  insights.push({ title, content: message, source: "CONVERSATION" });
  if (insights.length >= 3) break;
}
```

Then set `updatesToExistingKnowledge: updates` in the returned `result` object (replacing the current `updatesToExistingKnowledge: []`). Ensure `UpdateSuggestion` is imported as a type in this file (from `lib/ai/provider.ts`; add it to the existing `provider.ts` type import). Remove the now-unused `existingKeys` set if the rewrite orphaned it.

- [ ] **Step 4: Instruct update proposals in the Anthropic prompt**

In `lib/prompts/distill.ts`, where the prompt renders `existingContext`, include the related insights AND principles with their ids/titles/content, and add an instruction. Add a block that lists them (adapt to the file's existing prompt-building style) and this directive text:

```
When the conversation refines, extends, confirms, or contradicts one of the EXISTING knowledge items below, DO NOT create a duplicate — instead emit an entry in "updatesToExistingKnowledge" with that item's targetId and targetType, an updateType of APPEND (add nuance), REVISE (restate), CONFIRM (the user reaffirmed it), or DEPRECATE (it is now wrong/outdated), a concise proposedChange, a reason, and a confidenceScore 0-100.

EXISTING INSIGHTS:
{for each relatedInsights: "- [INSIGHT ${id}] ${title}: ${content}"}
EXISTING PRINCIPLES:
{for each relatedPrinciples: "- [PRINCIPLE ${id}] ${title}: ${content}"}
```

> Match the file's actual template mechanics (string concatenation / template literal). The `relatedPrinciples` field is optional on `DistillContext` — guard with `?? []`. Do not change the JSON output contract; `DistillResultSchema` already validates the (now-extended) shape.

- [ ] **Step 5: Run test + full suite**

Run: `npx vitest run tests/ai/fallbackUpdate.test.ts && npx vitest run`
Expected: PASS (both new tests; existing fallback/distill tests still green — if a prior fallback test asserted near-duplicates are silently dropped with zero updates, update it to expect the APPEND proposal).

- [ ] **Step 6: Commit**

```bash
git add lib/ai/fallback.ts lib/prompts/distill.ts tests/ai/fallbackUpdate.test.ts
git commit -m "feat: providers propose updates for existing knowledge (fallback APPEND + prompt)"
```

---

### Task 4: Apply — repos + applyKnowledgeUpdate + `POST /api/knowledge-updates`

**Files:**

- Modify: `lib/storage/principles.ts` (`+updatePrinciple`), `lib/storage/skills.ts` (`+updateSkillMeta`)
- Create: `lib/storage/patterns.ts` (`getMistakePattern`, `updateMistakePattern`)
- Create: `lib/storage/knowledgeUpdates.ts` (`applyKnowledgeUpdate`)
- Create: `app/api/knowledge-updates/route.ts` (`POST`)
- Test: `tests/storage/applyKnowledgeUpdate.test.ts`, `tests/api/knowledgeUpdates.test.ts`

**Interfaces:**

- Consumes: `getInsight`/`updateInsight`, `getPrinciple`/`updatePrinciple`, `getSkill`/`updateSkillMeta`, `getMistakePattern`/`updateMistakePattern`, `createLink`, `KnowledgeUpdateInput` (Task 1), the entity input Zods.
- Produces: `applyKnowledgeUpdate(input: KnowledgeUpdateInputT): Promise<{ ok: true } | { ok: false; error: string }>` — mutates the target in place (Zod re-validated), then `createLink`s the provenance edge (`CONVERSATION <relation> <targetType>`). Rejects unsupported `(targetType, updateType)`. `POST /api/knowledge-updates` validates the body and returns 200/400.

- [ ] **Step 1: Write the failing test**

Create `tests/storage/applyKnowledgeUpdate.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, getInsight } from "@/lib/storage/insights";
import { applyKnowledgeUpdate } from "@/lib/storage/knowledgeUpdates";
import { getLinksFor } from "@/lib/storage/knowledgeLinks";

beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

async function seedInsight() {
  return createInsight({
    title: "Protect compounding",
    content: "Discipline sustains it.",
    source: "MANUAL",
    status: "GROWING",
  });
}

describe("applyKnowledgeUpdate (INSIGHT)", () => {
  it("APPEND appends to content and adds a CONVERSATION UPDATES INSIGHT edge", async () => {
    const ins = await seedInsight();
    const res = await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: ins.id,
      updateType: "APPEND",
      proposedChange: "Speculation interrupts it.",
      conversationId: "c1",
    });
    expect(res.ok).toBe(true);
    const after = await getInsight(ins.id);
    expect(after?.content).toContain("Discipline sustains it.");
    expect(after?.content).toContain("Speculation interrupts it.");
    const links = await getLinksFor("INSIGHT", ins.id);
    expect(
      links.some(
        (l) =>
          l.sourceType === "CONVERSATION" &&
          l.sourceId === "c1" &&
          l.relationType === "UPDATES",
      ),
    ).toBe(true);
  });

  it("CONFIRM advances status and raises confidenceScore + CONFIRMS edge", async () => {
    const ins = await seedInsight();
    await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: ins.id,
      updateType: "CONFIRM",
      proposedChange: "reaffirmed",
      confidenceScore: 85,
      conversationId: "c1",
    });
    const after = await getInsight(ins.id);
    expect(after?.status).toBe("CONFIRMED");
    expect(after?.confidenceScore).toBe(85);
    const links = await getLinksFor("INSIGHT", ins.id);
    expect(links.some((l) => l.relationType === "CONFIRMS")).toBe(true);
  });

  it("DEPRECATE marks (never deletes) + DEPRECATES edge", async () => {
    const ins = await seedInsight();
    await applyKnowledgeUpdate({
      targetType: "INSIGHT",
      targetId: ins.id,
      updateType: "DEPRECATE",
      proposedChange: "superseded by a better framing",
      conversationId: "c1",
    });
    const after = await getInsight(ins.id);
    expect(after).not.toBeNull(); // node still exists
    expect(after?.status).toBe("DEPRECATED");
    expect(after?.deprecatedAt).toBeTruthy();
    const links = await getLinksFor("INSIGHT", ins.id);
    expect(links.some((l) => l.relationType === "DEPRECATES")).toBe(true);
  });

  it("rejects an unsupported (targetType, updateType) pair", async () => {
    const res = await applyKnowledgeUpdate({
      targetType: "SKILL",
      targetId: "s1",
      updateType: "APPEND",
      proposedChange: "x",
      conversationId: "c1",
    });
    expect(res.ok).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/applyKnowledgeUpdate.test.ts`
Expected: FAIL — `applyKnowledgeUpdate` is not exported.

- [ ] **Step 3: Add `updatePrinciple` (dual-write) to `lib/storage/principles.ts`**

```typescript
import {
  deleteLinksFor,
  principleLinkInputs,
  syncLinks,
} from "./knowledgeLinks";
// (deleteLinksFor may already be imported; merge the import)

export async function updatePrinciple(
  id: string,
  input: Partial<PrincipleInputT>,
) {
  const { relatedInsightIds: _i, relatedSkillIds: _s, ...scalar } = input;
  const row = await prisma.investmentPrinciple.update({
    where: { id },
    data: { ...scalar, ...serializeRelations(input) },
  });
  await syncLinks(principleLinkInputs(id, input)); // AD-17 dual-write (additive)
  return row;
}
```

> `serializeRelations` already exists in this file (used by `createPrinciple`). If it is not exported at module scope, reuse the same helper `createPrinciple` uses.

- [ ] **Step 4: Add `updateSkillMeta` to `lib/storage/skills.ts` and create `lib/storage/patterns.ts`**

In `lib/storage/skills.ts`:

```typescript
export function updateSkillMeta(
  id: string,
  data: {
    confidenceScore?: number;
    deprecatedAt?: Date;
    deprecatedReason?: string;
  },
) {
  return prisma.investmentSkill.update({ where: { id }, data });
}
```

Create `lib/storage/patterns.ts`:

```typescript
import { prisma } from "./prisma";

export function getMistakePattern(id: string) {
  return prisma.mistakePattern.findUnique({ where: { id } });
}

export function updateMistakePattern(
  id: string,
  data: {
    confidenceScore?: number;
    deprecatedAt?: Date;
    deprecatedReason?: string;
  },
) {
  return prisma.mistakePattern.update({ where: { id }, data });
}
```

- [ ] **Step 5: Create `lib/storage/knowledgeUpdates.ts`**

```typescript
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
```

> `updateInsight`/`updatePrinciple` accept a `Partial` of the entity input; passing `{ content }`/`{ status, confidenceScore }`/`{ status, deprecatedAt, deprecatedReason }` validates because those keys are in the (Task-1-extended) input Zod. `getSkill` exists in `skills.ts`; `getInsight`/`getPrinciple` exist. If `updateInsight`'s param type rejects `deprecatedAt` as a `Date`, ensure Task 1 added `deprecatedAt: z.coerce.date().optional()` to `InsightInput`/`PrincipleInput` (it did).

- [ ] **Step 6: Create the API route + its test**

Create `app/api/knowledge-updates/route.ts`:

```typescript
import { applyKnowledgeUpdate } from "@/lib/storage/knowledgeUpdates";
import { readJsonBody } from "@/lib/api/json";
import { KnowledgeUpdateInput } from "@/lib/types";

/** POST /api/knowledge-updates — apply an accepted update proposal in place (AD-18). */
export async function POST(req: Request) {
  const body = await readJsonBody(req);
  if (!body.ok)
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  const parsed = KnowledgeUpdateInput.safeParse(body.data);
  if (!parsed.success)
    return Response.json({ error: parsed.error.message }, { status: 400 });
  const result = await applyKnowledgeUpdate(parsed.data);
  if (!result.ok)
    return Response.json({ error: result.error }, { status: 400 });
  return Response.json({ ok: true });
}
```

Create `tests/api/knowledgeUpdates.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, getInsight } from "@/lib/storage/insights";
import { POST } from "@/app/api/knowledge-updates/route";

function req(body: unknown): Request {
  return new Request("http://test/api/knowledge-updates", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}
beforeEach(async () => {
  await prisma.knowledgeLink.deleteMany();
  await prisma.investmentInsight.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("POST /api/knowledge-updates", () => {
  it("applies an APPEND and returns 200", async () => {
    const ins = await createInsight({
      title: "T",
      content: "base",
      source: "MANUAL",
      status: "DRAFT",
    });
    const res = await POST(
      req({
        targetType: "INSIGHT",
        targetId: ins.id,
        updateType: "APPEND",
        proposedChange: "more",
        conversationId: "c1",
      }),
    );
    expect(res.status).toBe(200);
    expect((await getInsight(ins.id))?.content).toContain("more");
  });

  it("rejects an invalid body with 400", async () => {
    const res = await POST(req({ targetType: "INSIGHT" }));
    expect(res.status).toBe(400);
  });

  it("rejects an unsupported op with 400", async () => {
    const res = await POST(
      req({
        targetType: "SKILL",
        targetId: "s1",
        updateType: "REVISE",
        proposedChange: "x",
        conversationId: "c1",
      }),
    );
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 7: Run tests + full suite + typecheck**

Run: `npx vitest run tests/storage/applyKnowledgeUpdate.test.ts tests/api/knowledgeUpdates.test.ts && npx vitest run && npx tsc --noEmit`
Expected: all PASS, 0 type errors.

- [ ] **Step 8: Commit**

```bash
git add lib/storage/principles.ts lib/storage/skills.ts lib/storage/patterns.ts lib/storage/knowledgeUpdates.ts app/api/knowledge-updates/route.ts tests/storage/applyKnowledgeUpdate.test.ts tests/api/knowledgeUpdates.test.ts
git commit -m "feat: apply knowledge updates in place + provenance edge (AD-18/AD-20)"
```

---

### Task 5: Distill-review actionable proposals + deprecated deemphasis

**Files:**

- Modify: `app/discuss/DistillPanel.tsx` (update proposals → accept/edit/reject)
- Modify: `app/insights/[id]/page.tsx` (deemphasize a DEPRECATED insight)
- Test: `tests/ui/updateProposal.test.tsx` (if the repo has a component-test harness) OR rely on the endpoint tests + a render assertion

**Interfaces:**

- Consumes: `POST /api/knowledge-updates` (Task 4); `conversationId` (already a prop of `DistillPanel`).
- Produces: each `updatesToExistingKnowledge` entry renders with an editable `proposedChange`, an **Apply** button (POSTs `{ targetType, targetId, updateType, proposedChange, confidenceScore, reason, conversationId }` and marks done), and a **Reject** (dismiss) button. The insight detail page shows a "Deprecated" badge and dims the card when `status === "DEPRECATED"`.

- [ ] **Step 1: Write the failing test**

Create `tests/ui/updateProposal.test.tsx` (mirror the repo's existing `tests/ui` render pattern; if none exists, place this assertion in an existing UI test file):

```tsx
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import DistillPanel from "@/app/discuss/DistillPanel";

// Mock the client fetch helpers used by DistillPanel.
const postJSON = vi.fn();
vi.mock("@/lib/client", async (orig) => ({
  ...(await orig()),
  postJSON: (...a: unknown[]) => postJSON(...a),
}));

beforeEach(() => postJSON.mockReset());

describe("DistillPanel update proposals", () => {
  it("Apply posts the proposal to /api/knowledge-updates with the conversationId", async () => {
    postJSON.mockResolvedValueOnce({
      conversationSummary: "s",
      insights: [],
      skills: [],
      journals: [],
      mistakePatterns: [],
      actions: [],
      reviews: [],
      suggestedLinks: [],
      updatesToExistingKnowledge: [
        {
          targetType: "INSIGHT",
          targetId: "i1",
          targetTitle: "Protect compounding",
          updateType: "APPEND",
          proposedChange: "speculation interrupts it",
          reason: "extends it",
          confidenceScore: 70,
        },
      ],
    });
    render(<DistillPanel conversationId="c1" />);
    fireEvent.click(screen.getByText(/Distill Knowledge/i));
    await waitFor(() =>
      screen.getByText(/Protect compounding|speculation interrupts it/i),
    );
    postJSON.mockResolvedValueOnce({ ok: true });
    fireEvent.click(screen.getByRole("button", { name: /Apply update/i }));
    await waitFor(() =>
      expect(postJSON).toHaveBeenCalledWith(
        "/api/knowledge-updates",
        expect.objectContaining({
          targetType: "INSIGHT",
          targetId: "i1",
          updateType: "APPEND",
          conversationId: "c1",
        }),
      ),
    );
  });
});
```

> If the repo's `tests/ui` uses a different render/mock convention, follow it; the load-bearing assertion is that clicking **Apply update** POSTs to `/api/knowledge-updates` with `conversationId`. `postJSON` in `DistillPanel` is imported from `@/lib/client`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ui/updateProposal.test.tsx`
Expected: FAIL — there is no "Apply update" button (the updates block is read-only today).

- [ ] **Step 3: Make the update proposals actionable in `DistillPanel.tsx`**

Extend the local `UpdateSuggestion` interface:

```typescript
interface UpdateSuggestion {
  targetType: string;
  targetId: string;
  updateType: string;
  proposedChange: string;
  reason: string;
  targetTitle?: string;
  confidenceScore?: number;
}
```

Replace the read-only `updatesToExistingKnowledge.map(...)` block with an actionable component. Add this component to the file:

```tsx
function UpdateProposal({
  u,
  conversationId,
  done,
  onDone,
}: {
  u: UpdateSuggestion;
  conversationId: string;
  done?: boolean;
  onDone: () => void;
}) {
  const [change, setChange] = useState(u.proposedChange);
  const [dismissed, setDismissed] = useState(false);
  const [error, setError] = useState("");
  const href = hrefFor(u.targetType, u.targetId);
  if (dismissed || done)
    return (
      <p style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
        {done
          ? `Applied ${u.updateType} to ${u.targetTitle ?? u.targetType}`
          : "Rejected"}
      </p>
    );
  return (
    <div
      style={{
        fontSize: "0.8rem",
        margin: "6px 0",
        borderTop: "1px solid var(--panel)",
        paddingTop: 6,
      }}
    >
      <div style={{ color: "var(--muted)" }}>
        {u.updateType} → {u.targetTitle ?? u.targetType}
        {typeof u.confidenceScore === "number"
          ? ` · ${u.confidenceScore}%`
          : ""}
        {href && (
          <>
            {" "}
            <Link href={href} style={{ color: "var(--accent)" }}>
              view target →
            </Link>
          </>
        )}
      </div>
      <textarea
        aria-label="Proposed change"
        value={change}
        onChange={(e) => setChange(e.target.value)}
        rows={2}
        style={{
          width: "100%",
          marginTop: 4,
          background: "var(--bg)",
          color: "var(--text)",
          border: "1px solid var(--panel)",
          borderRadius: 6,
          padding: "0.3rem",
        }}
      />
      {error && (
        <p role="alert" style={{ color: "var(--red)" }}>
          {error}
        </p>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
        <button
          type="button"
          onClick={async () => {
            setError("");
            try {
              await postJSON("/api/knowledge-updates", {
                targetType: u.targetType,
                targetId: u.targetId,
                updateType: u.updateType,
                proposedChange: change,
                reason: u.reason,
                confidenceScore: u.confidenceScore,
                conversationId,
              });
              onDone();
            } catch (e) {
              setError(e instanceof Error ? e.message : "Apply failed");
            }
          }}
        >
          Apply update
        </button>
        <button type="button" onClick={() => setDismissed(true)}>
          Reject
        </button>
      </div>
    </div>
  );
}
```

In the `<Card title="Suggested links & updates">` block, replace the `updatesToExistingKnowledge.map(...)` read-only paragraphs with:

```tsx
{
  result.updatesToExistingKnowledge.map((u, idx) => (
    <UpdateProposal
      key={`u${idx}`}
      u={u}
      conversationId={conversationId}
      done={done[`u${idx}`]}
      onDone={() => mark(`u${idx}`)}
    />
  ));
}
```

- [ ] **Step 4: Deemphasize a DEPRECATED insight on the detail page**

In `app/insights/[id]/page.tsx`, the `Insight` interface already has `status`. Add `deprecatedReason?: string | null` to it. Where the insight header/title renders, add a badge + dim when deprecated:

```tsx
{
  insight.status === "DEPRECATED" && (
    <p
      style={{
        fontSize: "0.75rem",
        color: "var(--muted)",
        fontStyle: "italic",
      }}
    >
      Deprecated
      {insight.deprecatedReason ? ` — ${insight.deprecatedReason}` : ""}
    </p>
  );
}
```

And apply a dimmed style to the main content wrapper when `insight.status === "DEPRECATED"` (e.g. `style={{ opacity: insight.status === "DEPRECATED" ? 0.6 : 1 }}` on the content container). Do NOT hide it — deprecation deemphasizes, never removes (AD-20).

- [ ] **Step 5: Run test + full suite + typecheck + build**

Run: `npx vitest run tests/ui/updateProposal.test.tsx && npx vitest run && npx tsc --noEmit && npx next build`
Expected: all PASS, 0 type errors, build succeeds.

- [ ] **Step 6: Commit**

```bash
git add app/discuss/DistillPanel.tsx "app/insights/[id]/page.tsx" tests/ui/updateProposal.test.tsx
git commit -m "feat: actionable update proposals in distill review + deprecated deemphasis"
```

---

## Self-Review

**Spec coverage (Phase 3 closed loop):**

- search existing knowledge → Task 2 (`findRelatedPrinciples` + route wiring, AD-19). ✓
- generate new candidates + update proposals → Task 3 (fallback APPEND + Anthropic prompt). ✓
- show both in review UI → Task 5 (actionable proposals). ✓
- accept/edit/reject → Task 5. ✓
- validate accepted mutation with Zod → Task 4 (`applyKnowledgeUpdate` routes through entity repos/Zod). ✓
- mutate in place → Task 4. ✓
- additive provenance edge → Task 4 (`createLink`, relation-by-updateType, AD-20). ✓
- refresh read model → the insight page reads `KnowledgeLink`/repo fresh on navigation; deprecated deemphasis Task 5. ✓
- DEPRECATE marks not deletes → Task 1 (columns) + Task 4 (status + deprecatedAt) + Task 5 (deemphasis). ✓
- non-goals (no proposal table/FSM/queue, no versions, no two-node merge, no edge deletion) → honored; MERGE realized as fallback APPEND (Task 3). ✓

**Placeholder scan:** No TBD/"handle edge cases". Conditional notes (prompt-template mechanics in Task 3, `tests/ui` convention in Task 5, `serializeRelations` reuse in Task 3/4) give concrete adaptation guidance, not hand-waves.

**Type consistency:** `KnowledgeUpdateInputT` (Task 1) consumed unchanged by `applyKnowledgeUpdate` (Task 4) + the route. `UpdateSuggestion`'s new optional fields (Task 1) match the `DistillResultSchema` additions, the fallback emissions (Task 3), and the DistillPanel interface (Task 5). `relationFor` returns `UPDATES`/`CONFIRMS`/`DEPRECATES`, all in `KNOWLEDGE_RELATION_TYPES` and covered by the `LEGAL_EDGES` `CONVERSATION …` triples (Task 1). `updatePrinciple`/`updateSkillMeta`/`updateMistakePattern` names match between definition (Task 4 steps 3–4) and `applyKnowledgeUpdate` (step 5).

---

## Out of Scope (later phases)

- **Fast-follow / Phase 4:** version snapshots + evolution history (REVISE is currently destructive); true edge revision — prune/re-point/remove (AD-16(d)/AD-20 keep edges additive); two-existing-node MERGE; a persisted proposal queue / review-later.
- **Phase 4:** multi-hop graph traversal + graph-based `retrieveRelevantMemory`.
- **Phase 2.5 (unchanged):** legacy `related*Ids` reader cutover + column drop.
- Deprecated-neighbor deemphasis inside `getRelatedKnowledge` results (only the insight's own deprecation is surfaced this phase); principle/skill/pattern detail-page deemphasis.
