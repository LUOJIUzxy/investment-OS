---
baseline_commit: 013cc0b6546c545a77d1ab696bd68ccc0da4c450
---
# Story 3.1: KnowledgeDistillationResult contract + FallbackProvider.distillConversation

Status: review

## Story

As a developer,
I want the distillation result type + Zod schema + a deterministic fallback implementation of `distillConversation`,
so that knowledge distillation works fully offline and every consumer (Anthropic provider, distill API, distill-review UI) shares one validated shape (AD-11).

## Acceptance Criteria

1. **AC1 — contract defined.** `lib/ai/provider.ts` defines `KnowledgeDistillationResult` (TS type) and `DistillResultSchema` (Zod) with the exact AD-11 top-level shape:
   `{ conversationSummary: string; insights: InsightDraft[]; skills: SkillDraft[]; journals: JournalDraft[]; mistakePatterns: MistakePatternDraft[]; actions: ActionDraft[]; reviews: ReviewDraft[]; suggestedLinks: LinkSuggestion[]; updatesToExistingKnowledge: UpdateSuggestion[] }`.
2. **AC2 — drafts are entity-compatible (AD-11).** Each `*Draft` carries (at least) the fields the target entity's existing input Zod requires, so an accepted draft validates against that entity's schema without remapping:
   - `InsightDraft` ⊇ `InsightInput` essentials → `{ title: string; content: string; source?: InsightSource (default "CONVERSATION"); confidence?: 1–5; tags?: string[] }`.
   - `SkillDraft` reuses the existing `SkillDraft` shape (name, market, strategyType, scenario?, …).
   - `JournalDraft` ⊇ `JournalInput` essentials → `{ title: string; marketView?: string; … }` (date may be filled at accept time).
   - `MistakePatternDraft` → `{ key: string; name: string; description: string; severity: "LOW"|"MEDIUM"|"HIGH" }`.
   - `ActionDraft` → partial of `ActionInput` (assetName?, market?, actionType?, strategyType?, …) — strict fields completed later in the Record form (AD-7).
   - `ReviewDraft` → partial of `ReviewInput` (actionId?, score?, lesson?, …).
   - `LinkSuggestion` → `{ sourceType; sourceId; targetType; targetId; reason }`.
   - `UpdateSuggestion` → `{ targetType: "INSIGHT"|"SKILL"|"PRINCIPLE"|"MISTAKE_PATTERN"; targetId: string; updateType: "APPEND"|"REVISE"|"DEPRECATE"|"CONFIRM"; proposedChange: string; reason: string }`.
3. **AC3 — interface method added.** `AIProvider` gains `distillConversation(conversation, existingContext): Promise<KnowledgeDistillationResult>` as the **7th** method. `ConversationForAI` and `DistillContext` input types are defined (minimal shapes — see Dev Notes; the real retrieval is Story 3.3).
4. **AC4 — deterministic fallback.** `FallbackProvider.distillConversation` returns a value that **passes `DistillResultSchema`**: it derives a `conversationSummary` and conservative heuristic **Insight** (and where clearly present, **Journal**) candidates from the user messages; returns **empty arrays** for the other candidate types and for `suggestedLinks`/`updatesToExistingKnowledge` (those need an LLM); never throws.
5. **AC5 — conservative / no-noise (FR-15).** A low-signal conversation (e.g. greetings only) yields an empty `insights` array (no fabricated advice). A substantive reflection yields ≥1 insight candidate.
6. **AC6 — dedup awareness (foundation for FR-13).** The fallback does not propose an insight whose title closely matches one already in `existingContext.relatedInsights` (simple normalized-text overlap is sufficient at this stage).
7. **AC7 — safety.** No buy/sell or price-prediction strings appear in any fallback-produced candidate.
8. **AC8 — green.** `npx tsc --noEmit` 0 errors (adding an interface method forces both providers to implement it — `AnthropicProvider.distillConversation` may be a thin stub here that Story 3.2 fleshes out, but it must compile and, per the established pattern, delegate to the fallback on error). Full `npm test` passes; new fallback tests cover AC4–AC7.

## Tasks / Subtasks

- [x] **Task 1 — Types + Zod contract** (AC1, AC2)
  - [x] In `lib/ai/provider.ts`, add the `*Draft`, `LinkSuggestion`, `UpdateSuggestion` types and the `KnowledgeDistillationResult` type.
  - [x] Add `DistillResultSchema` (Zod) validating that exact shape; export both.
  - [x] Add `ConversationForAI` (`{ id?: string; title?: string | null; messages: { role: string; content: string }[] }`) and `DistillContext` (`{ relatedInsights: { id: string; title: string; content: string }[]; relatedActions?: …; relatedReviews?: …; relatedSkills?: …; relatedPatterns?: … }`) input types.
- [x] **Task 2 — Interface method** (AC3, AC8)
  - [x] Add `distillConversation(conversation: ConversationForAI, existingContext: DistillContext): Promise<KnowledgeDistillationResult>` to `AIProvider`.
  - [x] Add a stub `distillConversation` to `AnthropicProvider` that delegates to `this.fallback.distillConversation(...)` (Story 3.2 implements the real Claude path). It must compile and keep tsc at 0.
- [x] **Task 3 — Fallback implementation** (AC4, AC5, AC6, AC7)
  - [x] Implement `FallbackProvider.distillConversation`: build `conversationSummary` (e.g. first user message, trimmed); extract candidate insights from substantive user messages (length/keyword heuristic, conservative); set `source: "CONVERSATION"`; dedup against `existingContext.relatedInsights`; return schema-valid empties for the rest.
  - [x] Guarantee schema validity (optionally `DistillResultSchema.parse(...)` the assembled object before returning).
- [x] **Task 4 — Tests** (AC4–AC7)
  - [x] `tests/ai/distill.test.ts`: substantive reflection → ≥1 insight + non-empty summary + schema-valid; low-signal → empty insights; dedup skips a near-duplicate of a `relatedInsights` entry; no buy/sell/price strings in output.
- [x] **Task 5 — Verify**: `npm test`, `npx tsc --noEmit`, commit.

## Dev Notes

### Architecture constraints (binding)

- **AD-11 (spine):** `KnowledgeDistillationResult` + `DistillResultSchema` are the **single** distillation contract in `lib/ai/provider.ts`; both providers return the same shape; each `*Draft` ⊇ the target entity's input-Zod fields; fallback may return empty arrays but never a divergent shape. [Source: ARCHITECTURE-SPINE.md#AD-11]
- **AD-6:** distillation emits **drafts only** — never persists. (Persistence happens on user accept in Story 3.5.) This story produces drafts; it writes nothing to the DB. [Source: ARCHITECTURE-SPINE.md#AD-6]
- **AD-B (inherited):** every `AIProvider` method has a deterministic fallback; the Anthropic path delegates to fallback on error/Zod-fail. [Source: ARCHITECTURE-SPINE.md#Inherited]
- **NFR-2 / AD-E:** no buy/sell advice, no price predictions, in any string. [Source: prd.md#NFR-2]

### Source tree (files to touch)

- **UPDATE** `lib/ai/provider.ts` — current state: defines `AIProvider` (6 methods), local `ActionForAI`/`ScoredAction`/`ScoredSkill`/`DecisionContext`, and Zod schemas `ReportSchema`/`JournalSummarySchema`/`PatternSuggestionsSchema`. Add the distill contract + 7th method here. Preserve all existing exports.
- **UPDATE** `lib/ai/fallback.ts` — current state: `FallbackProvider implements AIProvider` with the 6 deterministic methods. Add `distillConversation`. Mirror the existing methods' deterministic, no-network style.
- **UPDATE** `lib/ai/anthropic.ts` — current state: `AnthropicProvider implements AIProvider`, has a `private fallback = new FallbackProvider()` and the `callClaude`/`parseJson` helpers + per-method try/catch→fallback. Add a `distillConversation` stub delegating to `this.fallback` (Story 3.2 implements the Claude call + `buildDistillPrompt`).
- **NEW** `tests/ai/distill.test.ts`.
- Reuse existing input Zod from `lib/types.ts`: `InsightInput`/`InsightSource`/`INSIGHT_SOURCES`, `SkillDraft`, `JournalInput`, `ActionInput`, `ReviewInput`.

### Patterns to follow (don't reinvent)

- Schema style: see `PatternSuggestionsSchema` / `JournalSummarySchema` in `lib/ai/provider.ts` for how Zod schemas + their TS types are declared and exported.
- Fallback determinism: see `FallbackProvider.summarizeJournal` / `suggestPatterns` (returns `[]`) in `lib/ai/fallback.ts` for the conservative, no-network heuristic style + the “never fabricate generic advice” rule.
- Test style: see `tests/ai/journal.test.ts` and `tests/ai/fallback.test.ts` (instantiate `new FallbackProvider()`, assert shape + content-flow + no buy/sell strings).

### Testing standards

- Vitest; tests are deterministic and offline (no key, no network — `FallbackProvider` directly). Assert `DistillResultSchema.safeParse(result).success === true`. Keep output pristine. `tsc` 0; `npm run build` unaffected (no routes/UI in this story).

### Project Structure Notes

- All work in `lib/ai/*` + one test file. No schema/migration, no routes, no UI. Aligns with the spine's structural seed (provider.ts gains the contract; fallback/anthropic gain the method).

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 3.1]
- [Source: _bmad-output/planning-artifacts/architecture/.../ARCHITECTURE-SPINE.md#AD-6, #AD-11, #AD-B]
- [Source: _bmad-output/planning-artifacts/prds/.../prd.md#FR-9..15, #NFR-2]

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (bmad-dev-story)

### Debug Log References

### Completion Notes List

- AD-11 contract added to lib/ai/provider.ts: KnowledgeDistillationResult + DistillResultSchema + the *Draft/LinkSuggestion/UpdateSuggestion types + ConversationForAI/DistillContext. (SkillDraftCandidate used for the skills array to avoid clashing with the existing lib/types `SkillDraft` Zod; documented.)
- AIProvider gains distillConversation as the 7th method; AnthropicProvider stub delegates to the fallback (Story 3.2 fills the Claude path).
- FallbackProvider.distillConversation: deterministic, schema-validated (DistillResultSchema.parse before return), conservative (>=80-char user messages only, capped at 3), source=CONVERSATION, dedup via 40-char normalized title key vs existingContext.relatedInsights; empties for all other candidate types + suggestedLinks + updatesToExistingKnowledge.
- Tests: tests/ai/distill.test.ts (4) — schema-valid + >=1 insight on a reflection; empty on low-signal; dedup skip; no buy/sell strings. tsc 0; full suite 222/222.

### File List

- M lib/ai/provider.ts
- M lib/ai/fallback.ts
- M lib/ai/anthropic.ts
- A tests/ai/distill.test.ts
