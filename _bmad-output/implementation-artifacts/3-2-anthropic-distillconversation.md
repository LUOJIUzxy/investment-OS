---
baseline_commit: 8774faaf
---

# Story 3.2: AnthropicProvider.distillConversation + prompt

Status: review

## Story

As a user, I want AI-powered distillation when an API key is set, so that conversation candidates are higher quality — with a safe fallback when the model errors.

## Acceptance Criteria

1. **AC1** `lib/prompts/distill.ts` exports `buildDistillPrompt(conversation, existingContext)` — embeds the transcript + existing-insight titles (dedup awareness), instructs strict JSON matching `KnowledgeDistillationResult`, behavioral/no-buy-sell/no-price-prediction, conservative (only meaningful signal).
2. **AC2** `AnthropicProvider.distillConversation` (replacing the Story 3.1 stub) calls `claude-opus-4-8`, parses, validates with `DistillResultSchema`, and **delegates to `this.fallback.distillConversation` on ANY error/validation failure** (AD-B / NFR-2).
3. **AC3** Tests (mocked SDK): a valid response is parsed and schema-valid; an SDK throw and malformed JSON both fall back to a schema-valid result.
4. **AC4** `tsc` 0; full suite green; no buy/sell or price-prediction language in the prompt.

## Tasks / Subtasks

- [x] **Task 1** Create `lib/prompts/distill.ts` `buildDistillPrompt` (AC1, AC4).
- [x] **Task 2** Replace the AnthropicProvider stub with the real Claude path (AC2); import `buildDistillPrompt` + `DistillResultSchema`.
- [x] **Task 3** `tests/ai/distill.anthropic.test.ts` — valid parse + SDK-throw fallback + malformed-JSON fallback (AC3).
- [x] **Task 4** Verify `npm test`, `npx tsc --noEmit`, commit.

## Dev Notes

- Mirror `summarizeJournal` in `lib/ai/anthropic.ts` (callClaude → parseJson → Schema.parse → fallback on catch) [Source: ARCHITECTURE-SPINE.md#AD-B].
- Prompt builder style: `lib/prompts/journal.ts`. SYSTEM_TONE is applied centrally by `callClaude` (system param) — do NOT re-embed it.
- The window cap (`DISTILL_MESSAGE_WINDOW`) is Story 3.3; for now the prompt may include the full transcript.
- [Source: epics.md#Story 3.2; prd.md#FR-9,#FR-15,#NFR-2]

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (bmad-dev-story)

### Completion Notes List

- buildDistillPrompt renders the USER/ASSISTANT transcript + existing-insight titles, demands strict JSON of the full KnowledgeDistillationResult shape, conservative + behavioral, no buy/sell/price.
- AnthropicProvider.distillConversation: callClaude(buildDistillPrompt) → parseJson → DistillResultSchema.parse (cast to KnowledgeDistillationResult) → fallback on any error.
- Tests mock @anthropic-ai/sdk: valid → parsed; throw + non-JSON → schema-valid fallback. tsc 0; suite green.

### File List

- A lib/prompts/distill.ts
- M lib/ai/anthropic.ts
- A tests/ai/distill.anthropic.test.ts
