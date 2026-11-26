---
baseline_commit: 3af7a09133add4ded775ca9a3a4477ca36b6816c
---

# Story G1.2: Backfill script (hard launch prerequisite)

Status: done

> **Implementation deviation (2026-07-29):** AC2 (CONVERSATION PRODUCED INSIGHT backfill)
> was dropped — `InvestmentInsight` has no `conversationId` column. Per AD-8, the
> KnowledgeLink is the sole source of truth for the conversation↔knowledge link, and the
> PRODUCED edge is already created at write time (AD-22) whenever a `conversationId` is
> provided to `POST /api/insights`. There is no FK to recover the edge from, so the script
> covers only REVIEW DERIVED_FROM ACTION (AC3). Verified with a seeded review: first run
> `Created: 1`, second run `Skipped: 1` (idempotent).

## Story

As a developer,
I want an idempotent backfill script that seeds `KnowledgeLink` rows for all existing records,
so that the graph view has meaningful edge data before V1 ships (AD-G8).

## Acceptance Criteria

1. **AC1 — Script exists at `scripts/backfill-graph-links.ts`** and is runnable via `npm run db:backfill-graph-links` (entry added to `package.json` `scripts`).

2. **AC2 — Covers `CONVERSATION PRODUCED INSIGHT`.** For every `InvestmentInsight` row where `conversationId` is non-null, calls `createLink({ sourceType: "CONVERSATION", sourceId: conversationId, targetType: "INSIGHT", targetId: insight.id, relationType: "PRODUCED" })`.

3. **AC3 — Covers `REVIEW DERIVED_FROM ACTION`.** For every `InvestmentReview` row, calls `createLink({ sourceType: "REVIEW", sourceId: review.id, targetType: "ACTION", targetId: review.actionId, relationType: "DERIVED_FROM" })`.

4. **AC4 — Idempotent.** Running the script twice produces the same DB state as running it once. `createLink` already provides the unique-key guard (returns existing row on duplicate). The script does not throw on a re-run.

5. **AC5 — Logs progress.** Prints to stdout: counts of insights processed, reviews processed, links created vs skipped (already existed), and a final `Backfill complete` line.

6. **AC6 — Does not touch other tables.** The script only reads `InvestmentInsight` and `InvestmentReview`, and writes `KnowledgeLink`. No other rows are created, updated, or deleted.

7. **AC7 — `npx tsc --noEmit` 0 errors** after the addition. `npm test` still green (script has no test file — verified by manual dry-run described in Dev Notes).

## Tasks / Subtasks

- [ ] **Task 1 — Add npm script entry** (AC1)
  - [ ] In `package.json`, in the `"scripts"` object, add:
    ```json
    "db:backfill-graph-links": "tsx scripts/backfill-graph-links.ts"
    ```

- [ ] **Task 2 — Write the backfill script** (AC2–AC6)
  - [ ] Create `scripts/backfill-graph-links.ts`:
    ```typescript
    #!/usr/bin/env tsx
    /**
     * scripts/backfill-graph-links.ts
     *
     * Usage: npm run db:backfill-graph-links
     *
     * Seeds KnowledgeLink rows for existing records that were created before
     * write-time link creation was wired (Story G1.1). Safe to re-run: createLink
     * is idempotent (unique-key guard returns existing row without error).
     *
     * Covers:
     *   CONVERSATION PRODUCED INSIGHT  — from InvestmentInsight.conversationId
     *   REVIEW DERIVED_FROM ACTION     — from InvestmentReview.actionId (non-nullable FK)
     */
    import { prisma } from "../lib/storage/prisma";
    import { createLink } from "../lib/storage/knowledgeLinks";

    async function backfill() {
      let created = 0;
      let skipped = 0;

      // --- CONVERSATION PRODUCED INSIGHT ---
      const insights = await prisma.investmentInsight.findMany({
        where: { conversationId: { not: null } },
        select: { id: true, conversationId: true },
      });
      console.log(
        `Processing ${insights.length} insight(s) with a conversationId…`,
      );
      for (const insight of insights) {
        const existing = await prisma.knowledgeLink.findUnique({
          where: {
            sourceType_sourceId_targetType_targetId_relationType: {
              sourceType: "CONVERSATION",
              sourceId: insight.conversationId!,
              targetType: "INSIGHT",
              targetId: insight.id,
              relationType: "PRODUCED",
            },
          },
        });
        if (existing) {
          skipped++;
        } else {
          await createLink({
            sourceType: "CONVERSATION",
            sourceId: insight.conversationId!,
            targetType: "INSIGHT",
            targetId: insight.id,
            relationType: "PRODUCED",
          });
          created++;
        }
      }

      // --- REVIEW DERIVED_FROM ACTION ---
      const reviews = await prisma.investmentReview.findMany({
        select: { id: true, actionId: true },
      });
      console.log(`Processing ${reviews.length} review(s)…`);
      for (const review of reviews) {
        const existing = await prisma.knowledgeLink.findUnique({
          where: {
            sourceType_sourceId_targetType_targetId_relationType: {
              sourceType: "REVIEW",
              sourceId: review.id,
              targetType: "ACTION",
              targetId: review.actionId,
              relationType: "DERIVED_FROM",
            },
          },
        });
        if (existing) {
          skipped++;
        } else {
          await createLink({
            sourceType: "REVIEW",
            sourceId: review.id,
            targetType: "ACTION",
            targetId: review.actionId,
            relationType: "DERIVED_FROM",
          });
          created++;
        }
      }

      console.log(
        `\nBackfill complete. Created: ${created}, Skipped (already existed): ${skipped}`,
      );
      await prisma.$disconnect();
    }

    backfill().catch((err) => {
      console.error("Backfill failed:", err);
      process.exit(1);
    });
    ```

- [ ] **Task 3 — Type check** (AC7)
  - [ ] Run `npx tsc --noEmit` — 0 errors.

- [ ] **Task 4 — Manual dry-run** (AC2–AC6)
  - [ ] Run `npm run db:backfill-graph-links` against the dev DB.
  - [ ] Verify output includes the two section headers and `Backfill complete`.
  - [ ] Run it a second time — must print the same counts with `Created: 0, Skipped: N`.

- [ ] **Task 5 — Full test suite check + commit** (AC7)
  - [ ] Run `npm test` — green (no new tests, existing tests unaffected).
  - [ ] `git add scripts/backfill-graph-links.ts package.json`
  - [ ] `git commit -m "feat(graph): add idempotent backfill script for CONVERSATION→INSIGHT and REVIEW→ACTION edges"`

## Dev Notes

### Architecture constraints (binding)

- **AD-G8 (graph spine):** The script is deterministic, idempotent, and a hard launch prerequisite. It must be run once in every environment (dev and prod) before V1 ships. Document this in the PR description.
- **AC6:** The script does NOT infer `INSIGHT SUPPORTS SKILL` or `INSIGHT PRODUCED ACTION` — no FK exists for either in the current schema. Those edges accumulate going forward via G1.1 write-time wiring.

### Source tree (files to touch)

- **CREATE** `scripts/backfill-graph-links.ts`.
- **MODIFY** `package.json` — add `"db:backfill-graph-links"` script entry.

### Patterns to follow

- Mirrors `scripts/embed-backfill.ts` in structure: import prisma + relevant storage module, fetch all rows, process, log counts, `$disconnect()`.
- `createLink` is imported from `lib/storage/knowledgeLinks` exactly as in G1.1 routes — same idempotent semantics.
- The unique index key name `sourceType_sourceId_targetType_targetId_relationType` is the Prisma-generated composite unique name — verify it matches the schema before running. If the name differs, replace the `findUnique` with `findFirst` using a `where` clause.

### No automated tests

The script is a one-shot migration tool. It is verified by manual dry-run (Task 4). The existing unit tests for `createLink` (idempotency, legal edge checks) already cover its correctness.
