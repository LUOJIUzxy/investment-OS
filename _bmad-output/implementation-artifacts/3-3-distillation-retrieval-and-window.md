---
baseline_commit: 5eba037ddb867e66fe6e8ff4692ed116105c92e5
---

# Story 3.3: Distillation retrieval + window constant

Status: review

## Story

As a developer, I want a bounded distillation window and a dedup-context retriever, so distillation stays within model limits (AD-10) and avoids duplicate insights (FR-13).

## Acceptance Criteria

1. **AC1** `DISTILL_MESSAGE_WINDOW` is a single exported constant in `lib/ai/provider.ts`, imported by both the provider and (later) the distill route — one owner (AD-10).
2. **AC2** `lib/search/index.ts` exports `findRelatedInsights(seed, limit?)` returning existing insights overlapping the seed (keyword-based on title+content), shaped as `{ id; title; content }[]` (the `DistillContext.relatedInsights` shape) — RAG-swappable behind the stable `lib/search` interface (NFR-5).
3. **AC3** Tests: `findRelatedInsights` returns overlapping insights and excludes unrelated ones; the window constant is a positive integer.
4. **AC4** `tsc` 0; full suite green.

## Tasks / Subtasks

- [x] **Task 1** Add `export const DISTILL_MESSAGE_WINDOW` to `lib/ai/provider.ts` (AC1).
- [x] **Task 2** Add `RelatedInsight` type + `findRelatedInsights` to `lib/search/index.ts`, reusing `tokenize`/`keywordScore` (AC2).
- [x] **Task 3** `tests/search/relatedInsights.test.ts` (AC3).
- [x] **Task 4** Verify + commit.

## Dev Notes

- Reuse the existing `tokenize`/`keywordScore` helpers and the `SearchSeed` shape in `lib/search/index.ts`. [Source: ARCHITECTURE-SPINE.md#AD-10, #NFR-5]
- [Source: epics.md#Story 3.3]

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (bmad-dev-story)

### Completion Notes List

- `DISTILL_MESSAGE_WINDOW = 40` exported from lib/ai/provider.ts (single owner).
- `findRelatedInsights(seed, limit=5)`: loads insights, keyword-scores title+content vs seed.q, returns score>0 sorted+capped as { id, title, content }.
- Tests: overlap returned / unrelated excluded; window is a positive int.

### File List

- M lib/ai/provider.ts
- M lib/search/index.ts
- A tests/search/relatedInsights.test.ts
