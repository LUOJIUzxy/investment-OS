---
title: "Reality-Check Review — Architecture Spine V1.1"
reviewer: Claude Code (automated)
date: 2026-06-28
scope: Verify spine assertions against actual codebase files
---

# Reality-Check Review — Architecture Spine V1.1

Verdict: **MOSTLY ACCURATE with two medium-severity mis-descriptions and one ASSUMPTION confirmed to need action.**

---

## Summary Counts

| Severity | Count |
| -------- | ----- |
| HIGH     | 0     |
| MEDIUM   | 2     |
| LOW      | 1     |
| INFO     | 3     |

---

## Findings

### MEDIUM-1 — AD-B: AIProvider has 6 methods, spine says "extends to 7"

**Spine asserts (AD-B, Consistency Conventions, Structural Seed):**

> "The provider gains `distillConversation(conversation, existingContext)` as the 7th method"

**Reality (`lib/ai/provider.ts` lines 134–173):**
The `AIProvider` interface currently has exactly **6 methods**:

1. `completeRecord`
2. `reviewAction`
3. `extractSkill`
4. `decisionCheck`
5. `summarizeJournal`
6. `suggestPatterns`

The count "7th" is therefore accurate as a description of the post-V1.1 target state (6 existing + 1 new = 7), but the framing in AD-B ("gains … as the 7th method") could be read as implying 7 already exist. This is mildly confusing but not wrong in intent. Implementers should be told explicitly: **there are currently 6 methods; V1.1 adds `distillConversation` as the 7th.**

No action required on the decision itself, but the story author should clarify the wording to avoid confusion.

---

### MEDIUM-2 — AD-B: `getProvider()` location is mis-attributed to `lib/ai/provider.ts`

**Spine asserts (AD-B):**

> "`getProvider()` picks `AnthropicProvider`|`FallbackProvider` by `ANTHROPIC_API_KEY`"
> "selector unchanged (`getProvider`)" referencing `lib/ai/provider.ts`

**Reality:**

- `lib/ai/provider.ts` — contains only the `AIProvider` **interface** and Zod schemas (`PatternSuggestionsSchema`, `JournalSummarySchema`, `ReportSchema`). It does NOT contain `getProvider()`.
- `lib/ai/index.ts` (lines 5–8) — this is where `getProvider()` actually lives:

```ts
export function getProvider(): AIProvider {
  return process.env.ANTHROPIC_API_KEY
    ? new AnthropicProvider()
    : new FallbackProvider();
}
```

The logic the spine describes (key-present → `AnthropicProvider`, absent → `FallbackProvider`) is **100% correct**. Only the implied file location is wrong. The Structural Seed entry `lib/ai/provider.ts + distillConversation, KnowledgeDistillationResult, DistillResultSchema` is correct for types/schemas; `getProvider()` belongs in `lib/ai/index.ts` and the spine's AD-9 note "selector unchanged (`getProvider`)" should reference `lib/ai/index.ts`.

**Impact:** Any developer looking in `provider.ts` for `getProvider()` won't find it. Low risk of real confusion but worth fixing in stories.

---

### LOW-1 — AD-D: `readJsonBody` module path is `lib/api/json.ts`, not implied by `lib/api`

**Spine asserts (AD-D):**

> "Mutating routes guard the body with `readJsonBody` (400 on malformed)"

**Reality:** `readJsonBody` exists and works exactly as described (`lib/api/json.ts` lines 7–16). The convention is real and confirmed in use across `app/api/journal/route.ts`, `app/api/actions/route.ts`, `app/api/profile/route.ts`, etc. This is not a defect — just confirming the path is `lib/api/json.ts` (not `lib/api.ts` or similar) so new route authors know where to import from.

No correction needed; this is a confirmation.

---

### INFO-1 — Stack versions confirmed accurate

**Spine says:** "Next.js 15 (App Router, React 19, TS) · Prisma 6 / SQLite · Zod · `@anthropic-ai/sdk` (`claude-opus-4-8`) · Vitest"

**Reality (`package.json`):**

- `next`: `^15.1.0` ✓
- `react`: `^19.0.0` ✓
- `@prisma/client` / `prisma`: `^6.3.0` ✓
- `zod`: `^3.24.0` ✓
- `@anthropic-ai/sdk`: `^0.40.0` ✓
- `vitest`: `^2.1.0` ✓
- Model `claude-opus-4-8` confirmed in `lib/ai/anthropic.ts` line 39 ✓

All version claims match.

---

### INFO-2 — Markdown renderer ASSUMPTION confirmed: none installed, one is genuinely needed

**Spine says (Stack section):**

> "Markdown rendering for assistant messages: if a renderer isn't already present, add a single small, well-maintained one — flagged as the only candidate new dep, `[ASSUMPTION]` confirm during stories."

**Reality:**

- `package.json` has no markdown rendering library (`react-markdown`, `marked`, `remark`, `showdown`, `micromark` — none present).
- The project's existing approach to rich text is `whiteSpace: pre-wrap` inline styles (confirmed in `app/journal/[id]/page.tsx` line 62, `app/skills/[id]/page.tsx` line 87) — plain text display only.
- `lib/export/markdown.ts` generates Markdown as a string for file export (uses `jszip`), it is not a renderer.

**Conclusion:** The `[ASSUMPTION]` is confirmed accurate. A Markdown renderer will be a genuinely new runtime dependency. Story authors must decide on a library (e.g. `react-markdown`) during the chat UI story. This is the only net-new runtime dependency V1.1 would introduce.

---

### INFO-3 — AD-C / AD-9: JSON-string column convention confirmed via `lib/storage/json.ts`

**Spine asserts (AD-C, AD-9):**

> "relation-id arrays stored as JSON-string columns via `lib/storage/json.ts`"

**Reality (`lib/storage/json.ts` lines 1–11):**

```ts
export function parseIds(s: string): string[] { ... }
export function stringifyIds(a: string[]): string { return JSON.stringify(a ?? []); }
```

Pattern is correct and the utility exists. New `InvestmentInsight` relation arrays must use these two helpers. Confirmed.

---

## Decisions Confirmed Accurate

| AD    | Claim                                            | Status                                                                                                           |
| ----- | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| AD-A  | Thin routes delegate to `lib/`                   | Confirmed                                                                                                        |
| AD-B  | Fallback-on-error pattern in `AnthropicProvider` | Confirmed                                                                                                        |
| AD-B  | `claude-opus-4-8` model id                       | Confirmed                                                                                                        |
| AD-B  | `getProvider()` key-gating logic                 | Confirmed (wrong file cite — see MEDIUM-2)                                                                       |
| AD-C  | One repo module per entity in `lib/storage/`     | Confirmed (8 existing modules: actions, decisionChecks, journal, prisma, profile, reviews, skills + json helper) |
| AD-C  | JSON-string column convention via `json.ts`      | Confirmed                                                                                                        |
| AD-C  | Zod input schemas in `lib/types.ts`              | Confirmed                                                                                                        |
| AD-D  | `readJsonBody` + Zod guard on mutating routes    | Confirmed                                                                                                        |
| Stack | All runtime dependency versions                  | Confirmed                                                                                                        |
| Stack | No markdown renderer installed                   | Confirmed — one will be needed                                                                                   |

---

## Recommended Fixes Before Story Authoring

1. **(MEDIUM-1)** In stories referencing the provider method count, write: "Add `distillConversation` as the 7th method to the `AIProvider` interface (currently 6 methods)."
2. **(MEDIUM-2)** In any story or design note citing where `getProvider()` lives, reference `lib/ai/index.ts`, not `lib/ai/provider.ts`. The Structural Seed line for `lib/ai/provider.ts` is correct (types/schemas only).
3. **(ASSUMPTION confirmed)** The chat UI story must explicitly select and add a Markdown renderer as a new runtime dependency. `react-markdown` is the natural choice for a React 19 / Next.js 15 app but should be validated by the story author.
