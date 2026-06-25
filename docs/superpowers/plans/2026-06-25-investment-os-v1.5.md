# Investment OS — V1.5 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the three V1.5 modules on top of the shipped V1 app — Investment Journal, the Mistake Pattern Engine (rule registry + AI suggestions), and Markdown/Obsidian export — lighting up the cockpit's Today's Focus / Top Mistakes sections that already read pattern rows.

**Architecture:** Additive only — the `InvestmentJournal` and `MistakePattern` tables already exist in the schema from V1. Journal gets a repository, API routes, UI, and a new `summarizeJournal` AI method. The Pattern Engine is a deterministic rule registry (`lib/patterns/`) plus an optional AI `suggestPatterns` method; it recomputes after each review and on demand, upserting `MistakePattern` rows. Markdown export adds `lib/export/` + `/api/export` producing single docs and `.zip` Obsidian vault bundles via `jszip`.

**Tech Stack:** Next.js 15 (App Router), Prisma/SQLite, Zod, Vitest — all existing. New dependency: `jszip` (for vault/folder export).

## Global Constraints

- Never emit direct buy/sell advice or price predictions in any prompt, fallback string, engine output, or UI copy. (Pattern names describe _behavior_, e.g. "FOMO chasing", never market calls.)
- App MUST stay fully functional with no `ANTHROPIC_API_KEY` (deterministic fallback). New AI methods (`summarizeJournal`, `suggestPatterns`) must have deterministic fallbacks and the Anthropic impl must delegate to fallback on any error/validation failure (match the existing pattern in `lib/ai/anthropic.ts`).
- Persistence: Prisma over SQLite. JSON-string array columns serialize on write / parse defensively on read (reuse `lib/storage/json.ts`).
- Reuse the shared UI pieces: `lib/client.ts`, `app/components/Field.tsx` (TextField/TextArea/SelectField), `app/components/Card.tsx`, `app/components/TrafficLight.tsx`. Match the established form + inline-error pattern.
- Every POST/PATCH route guards the body with `readJsonBody` (`lib/api/json.ts`) → 400 on malformed JSON; Zod-validate schema'd bodies.
- Next 15: interactive pages are `"use client"`; server components `await` dynamic `params`; client components never import server-only storage.
- Tests run with `npm test` (Vitest, `fileParallelism:false` already set). Every non-UI task is TDD. `npx tsc --noEmit` must stay at 0 errors; `npm run build` must stay clean.
- Commit after every task. No new tsc errors introduced by any task.

---

### Task 1: Journal storage + input schema

**Files:**

- Modify: `lib/types.ts` (add `JournalInput` + `JournalInputT`)
- Create: `lib/storage/journal.ts`
- Test: `tests/storage/journal.test.ts`

**Interfaces:**

- Consumes: `prisma` (`lib/storage/prisma.ts`).
- Produces:
  - `JournalInput` Zod schema: `{ title: string(min1), date: string.datetime(), marketView?, macroThoughts?, sectorThoughts?, mistakesThisWeek?, lessonsThisWeek?, newIdeas?, tags?: string[] }`; `JournalInputT = z.infer<...>`.
  - `createJournal(input: JournalInputT)`, `getJournal(id)`, `listJournals()`, `updateJournal(id, partial)`. Tags via `connectOrCreate` (mirror `lib/storage/actions.ts` `tagConnect`). `include: { tags: true }`. `listJournals` orders by `date` desc.

- [ ] **Step 1: Write `tests/storage/journal.test.ts`**

```ts
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import {
  createJournal,
  getJournal,
  listJournals,
  updateJournal,
} from "@/lib/storage/journal";

beforeEach(async () => {
  await prisma.investmentJournal.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

it("creates a journal with tags", async () => {
  const j = await createJournal({
    title: "Week 26",
    date: new Date().toISOString(),
    marketView: "AI stretched",
    tags: ["macro", "ai"],
  } as any);
  const got = await getJournal(j.id);
  expect(got?.title).toBe("Week 26");
  expect(got?.tags.map((t: any) => t.name).sort()).toEqual(["ai", "macro"]);
});

it("lists journals newest first", async () => {
  await createJournal({
    title: "Older",
    date: "2026-01-01T00:00:00.000Z",
  } as any);
  await createJournal({
    title: "Newer",
    date: "2026-06-01T00:00:00.000Z",
  } as any);
  const list = await listJournals();
  expect(list[0].title).toBe("Newer");
});

it("updates a journal", async () => {
  const j = await createJournal({
    title: "Draft",
    date: new Date().toISOString(),
  } as any);
  const u = await updateJournal(j.id, { lessonsThisWeek: "size down on FOMO" });
  expect(u.lessonsThisWeek).toBe("size down on FOMO");
});
```

- [ ] **Step 2: Run → FAIL.** `npm test -- tests/storage/journal.test.ts`

- [ ] **Step 3: Add `JournalInput` to `lib/types.ts`**

```ts
export const JournalInput = z.object({
  title: z.string().min(1),
  date: z.string().datetime(),
  marketView: z.string().optional(),
  macroThoughts: z.string().optional(),
  sectorThoughts: z.string().optional(),
  mistakesThisWeek: z.string().optional(),
  lessonsThisWeek: z.string().optional(),
  newIdeas: z.string().optional(),
  tags: z.array(z.string()).optional(),
});
export type JournalInputT = z.infer<typeof JournalInput>;
```

- [ ] **Step 4: Implement `lib/storage/journal.ts`**

```ts
import { prisma } from "./prisma";
import type { JournalInputT } from "@/lib/types";

const include = { tags: true } as const;
function tagConnect(tags?: string[]) {
  return (tags ?? []).map((name) => ({ where: { name }, create: { name } }));
}

export async function createJournal(input: JournalInputT) {
  const { tags, date, ...rest } = input;
  return prisma.investmentJournal.create({
    data: {
      ...rest,
      date: new Date(date),
      tags: { connectOrCreate: tagConnect(tags) },
    },
    include,
  });
}
export function getJournal(id: string) {
  return prisma.investmentJournal.findUnique({ where: { id }, include });
}
export function listJournals() {
  return prisma.investmentJournal.findMany({
    include,
    orderBy: { date: "desc" },
  });
}
export function updateJournal(id: string, data: Record<string, unknown>) {
  return prisma.investmentJournal.update({ where: { id }, data, include });
}
```

- [ ] **Step 5: Run → PASS.** `npm test -- tests/storage/journal.test.ts`

- [ ] **Step 6: Commit** `git add -A && git commit -m "feat: journal storage repository and input schema"`

---

### Task 2: Journal AI summarize (extend AIProvider)

**Files:**

- Modify: `lib/ai/provider.ts` (add `summarizeJournal` to `AIProvider` + a `JournalSummarySchema` Zod), `lib/ai/fallback.ts`, `lib/ai/anthropic.ts`
- Create: `lib/prompts/journal.ts`
- Test: `tests/ai/journal.test.ts`

**Interfaces:**

- Consumes: `JournalInputT` (Task 1), existing `SYSTEM_TONE` (`lib/prompts/system.ts`).
- Produces:
  - `AIProvider.summarizeJournal(entry: JournalForAI): Promise<{ themes: string[]; linkedSkillSuggestions: string[] }>` where `JournalForAI` = the journal text fields (`title, marketView?, macroThoughts?, sectorThoughts?, mistakesThisWeek?, lessonsThisWeek?, newIdeas?` — all `string | null | undefined`).
  - `JournalSummarySchema` (Zod) validating `{ themes: string[]; linkedSkillSuggestions: string[] }`.
  - `buildJournalPrompt(entry)` in `lib/prompts/journal.ts` embedding `SYSTEM_TONE`, asking for strict JSON of that shape.
  - Fallback: extract `themes` from non-empty fields (e.g. derive short phrases from `marketView`/`macroThoughts`/`sectorThoughts`/`newIdeas`; dedupe; cap ~5); `linkedSkillSuggestions` = the mistakes/lessons phrased as candidate skill ideas (calm, specific). Never generic platitudes.
  - Anthropic: call `claude-opus-4-8`, validate with `JournalSummarySchema`, delegate to a `FallbackProvider` instance on any error/validation failure (mirror existing methods).

- [ ] **Step 1: Write `tests/ai/journal.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { FallbackProvider } from "@/lib/ai/fallback";
const ai = new FallbackProvider();
it("summarizes a journal into themes + skill suggestions", async () => {
  const r = await ai.summarizeJournal({
    title: "Week 26",
    marketView: "AI valuations stretched",
    mistakesThisWeek: "chased a breakout",
    lessonsThisWeek: "wait for pullback",
  } as any);
  expect(Array.isArray(r.themes)).toBe(true);
  expect(r.themes.length).toBeGreaterThan(0);
  expect(Array.isArray(r.linkedSkillSuggestions)).toBe(true);
});
it("handles an empty-ish entry without crashing", async () => {
  const r = await ai.summarizeJournal({ title: "Quiet week" } as any);
  expect(Array.isArray(r.themes)).toBe(true);
});
```

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement** the interface addition + `JournalSummarySchema` in `lib/ai/provider.ts`, `lib/prompts/journal.ts`, the fallback method, and the Anthropic method (with fallback-on-error). Add `JournalForAI` type export.

- [ ] **Step 4: Run → PASS.** `npm test -- tests/ai/journal.test.ts`. Also run `npx tsc --noEmit` (adding a method to the interface forces both providers to implement it — confirm 0 errors).

- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: summarizeJournal AI method with deterministic fallback"`

---

### Task 3: Journal API routes

**Files:**

- Create: `app/api/journal/route.ts` (GET list, POST create), `app/api/journal/[id]/route.ts` (GET, PATCH), `app/api/journal/summarize/route.ts` (POST → summarizeJournal)
- Test: `tests/api/journal.test.ts`

**Interfaces:**

- Consumes: journal storage (Task 1), `JournalInput` Zod, `getProvider()` (Task 2), `readJsonBody`.
- Produces:
  - `POST /api/journal` validates `JournalInput` → `createJournal`; invalid → 400. `GET` → `listJournals`.
  - `GET/PATCH /api/journal/[id]` (await params). PATCH: `readJsonBody` guard, object guard, whitelist journal fields (`title, date, marketView, macroThoughts, sectorThoughts, mistakesThisWeek, lessonsThisWeek, newIdeas`), coerce `date` string→Date, try/catch → 400 (mirror `app/api/actions/[id]/route.ts`).
  - `POST /api/journal/summarize` (body = journal text fields) → `getProvider().summarizeJournal(entry)` → `{ themes, linkedSkillSuggestions }`.

- [ ] **Step 1: Write `tests/api/journal.test.ts`** — POST valid→200+json; POST invalid (missing title)→400; GET list shape; POST /summarize → `{themes, linkedSkillSuggestions}` arrays. Reset `investmentJournal` rows in `beforeEach`. FallbackProvider (no key).

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement the routes** (thin handlers, mirror existing `app/api/actions/*`).

- [ ] **Step 4: Run → PASS.** `npm test -- tests/api/journal.test.ts`

- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: journal API routes (list/create/get/patch/summarize)"`

---

### Task 4: Journal UI

**Files:**

- Create: `app/journal/page.tsx` (list), `app/journal/new/page.tsx` (form + summarize), `app/journal/[id]/page.tsx` (detail + edit)
- Test: `tests/ui/journalForm.test.tsx`

**Interfaces:**

- Consumes: `/api/journal*` routes, shared `Field`/`Card`/`client`.
- Produces: working journal create/list/detail. `new` form has all journal fields (title, date defaulting to now, marketView, macroThoughts, sectorThoughts, mistakesThisWeek, lessonsThisWeek, newIdeas, tags csv). A "Summarize" button → POST `/api/journal/summarize` renders `themes` + `linkedSkillSuggestions` in a Card (non-blocking, inline error). Submit → POST `/api/journal` → navigate to `/journal/[id]`. Detail shows fields; edit via PATCH. Considered empty states.

- [ ] **Step 1: Write `tests/ui/journalForm.test.tsx`** — renders required `title`; empty title shows validation + no fetch; "Summarize" calls `/api/journal/summarize` and renders returned themes. Mock fetch. FAIL.
- [ ] **Step 2: FAIL → 3: Implement → 4: PASS.** Also `npx tsc --noEmit` clean.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: Journal UI (list/new/detail) with AI summarize"`

---

### Task 5: Mistake Pattern Engine — rule registry + recompute

**Files:**

- Create: `lib/patterns/rules.ts`, `lib/patterns/engine.ts`
- Test: `tests/patterns/engine.test.ts`

**Interfaces:**

- Consumes: `prisma`, action+review records.
- Produces:
  - `lib/patterns/rules.ts`: `interface PatternRule { key: string; name: string; description: string; baseSeverity: "LOW"|"MEDIUM"|"HIGH"; matches(ctx: RuleContext): boolean; impact(ctx: RuleContext): number }` and `export const RULES: PatternRule[]`. `RuleContext = { action: ActionWithReview; review: Review; priorActions: ActionWithReview[] }` (priorActions = same-asset earlier actions, for averaging-down/revenge detection). Seeded rules with these keys: `fomo_chasing`, `averaging_down_losers`, `ignoring_stop_loss`, `overconfidence_after_wins`, `revenge_trading`, `chasing_momentum`. Each predicate is pure over the context (use case-insensitive keyword checks on free-text fields + the structured fields). `impact` returns an estimated signed loss magnitude: parse a leading number/percent from `review.priceMovement` when present, else a fixed per-occurrence weight (e.g. `1`).
  - `lib/patterns/engine.ts`: `recomputePatterns(): Promise<MistakePatternRow[]>` — loads all reviewed actions (with review + asset), for each runs every rule; aggregates per rule key: `occurrenceCount`, `cumulativeImpact` (sum of `impact`), `lastSeen` (max action.time), and `relatedActions` (the matching action ids). Computes `severity` from frequency×impact (`>=3 occurrences OR cumulativeImpact>=5 → HIGH`; `>=2 → MEDIUM`; else the rule's `baseSeverity`). UPSERTS `MistakePattern` by `key` (set name/description/severity/occurrenceCount/cumulativeImpact/lastSeen; `set` the `relatedActions` relation). Patterns with 0 occurrences are removed/zeroed (delete the row so the dashboard only shows live patterns). Deterministic and idempotent (re-running yields the same rows). Export `detectForReviewedAction(actionId)` as a thin wrapper that calls `recomputePatterns()` (MVP: full recompute is cheap at this scale).

- [ ] **Step 1: Write `tests/patterns/engine.test.ts`** — seed actions+reviews crafting: (a) a FOMO short-term failed-thesis action → `fomo_chasing` fires; (b) a clean planned long-term win → NO pattern fires; (c) two consecutive same-asset losing buys → `averaging_down_losers`; assert `recomputePatterns()` upserts the expected rows with `occurrenceCount`/`relatedActions`; assert re-running is idempotent (counts don't double). Reset rows in `beforeEach` (delete reviews→actions→assets→mistakePattern). FAIL.
- [ ] **Step 2: FAIL → 3: Implement `rules.ts` then `engine.ts` → 4: PASS.**
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: mistake pattern engine rule registry + recompute"`

---

### Task 6: Pattern Engine — AI suggestions, review hook, API

**Files:**

- Modify: `lib/ai/provider.ts` (+`suggestPatterns`), `lib/ai/fallback.ts`, `lib/ai/anthropic.ts`, `app/api/reviews/route.ts` (hook), `lib/patterns/engine.ts` (merge AI suggestions)
- Create: `lib/prompts/patterns.ts`, `app/api/patterns/route.ts`
- Test: `tests/api/patterns.test.ts`

**Interfaces:**

- Consumes: engine (Task 5), `getProvider()`.
- Produces:
  - `AIProvider.suggestPatterns(cases: { action: ActionForAI; review: ReviewForAI }[]): Promise<{ key: string; name: string; description: string; severity: "LOW"|"MEDIUM"|"HIGH"; relatedActionIds: string[] }[]>` + `PatternSuggestionsSchema` Zod. Fallback returns `[]` (deterministic — no AI). Anthropic implements with fallback-on-error. Keys must be slug-cased and must NOT collide with the seeded rule keys (engine prefixes AI keys with `ai_` defensively).
  - `recomputePatterns({ withAi?: boolean })`: when `withAi` and a key is set, after the rule pass it calls `suggestPatterns` over the losing/failed cases and upserts any returned novel patterns (validated, deduped by key, `ai_`-prefixed). Default `withAi:false` so the deterministic path is unchanged.
  - `app/api/reviews/route.ts`: after `upsertReview`, fire-and-await `recomputePatterns()` (deterministic) so the cockpit updates immediately. Keep the response as the review (don't block on AI).
  - `app/api/patterns/route.ts`: `GET` → list `MistakePattern` rows (ranked: occurrenceCount desc, cumulativeImpact desc) including `relatedActions`; `POST` → trigger `recomputePatterns({ withAi: true })` and return the refreshed list.

- [ ] **Step 1: Write `tests/api/patterns.test.ts`** — seed a FOMO failed case + a review via the reviews route (POST /api/reviews) and assert a `mistakePattern` row now exists (proves the hook ran); GET /api/patterns returns ranked rows; POST /api/patterns recomputes without error (FallbackProvider → no AI patterns, still succeeds). FAIL.
- [ ] **Step 2: FAIL → 3: Implement → 4: PASS.** `npx tsc --noEmit` clean (interface gained a method → both providers implement it).
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: pattern AI suggestions + review-hook recompute + patterns API"`

---

### Task 7: Patterns UI + cockpit verification

**Files:**

- Create: `app/patterns/page.tsx`
- Modify: `app/page.tsx` only if the dashboard needs a tweak to surface populated patterns (verify first; the dashboard already reads `mistakePattern` rows for Today's Focus / Top Mistakes)
- Test: `tests/ui/patterns.test.tsx`

**Interfaces:**

- Consumes: `/api/patterns`, shared components incl. `TrafficLight` (severity → color), `client`.
- Produces: `/patterns` page listing patterns ranked, each showing name, description, severity (HIGH→RED/MEDIUM→YELLOW/LOW→GREEN via a small severity→light map), occurrenceCount, cumulativeImpact, last seen, and related-action links (`/actions/[id]`). A "Recompute (with AI suggestions)" button → POST `/api/patterns` → refresh. Empty state ("No recurring patterns detected yet — they appear as you review more actions."). Calm copy (behavioral, never market calls).

- [ ] **Step 1: Write `tests/ui/patterns.test.tsx`** — renders a mocked patterns list (name, severity badge, occurrence, related link href); empty state when `[]`. Mock fetch. FAIL.
- [ ] **Step 2: FAIL → 3: Implement.** Verify the dashboard now lights up Today's Focus / Top Mistakes against real rows; tweak `app/page.tsx` only if a field/path is wrong. **→ 4: PASS.** `npx tsc --noEmit` clean.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: Patterns UI + cockpit pattern wiring"`

---

### Task 8: Markdown / Obsidian export

**Files:**

- Modify: `package.json` (add `jszip`)
- Create: `lib/export/markdown.ts`, `app/api/export/route.ts`
- Test: `tests/export/markdown.test.ts`

**Interfaces:**

- Consumes: storage repositories + `prisma` (read all entities), `jszip`.
- Produces:
  - `lib/export/markdown.ts`:
    - `actionToMarkdown(a)`, `reviewToMarkdown(r, action)`, `skillToMarkdown(s)`, `journalToMarkdown(j)`, `patternToMarkdown(p)` — each returns Obsidian-style Markdown: YAML frontmatter (id, type, key fields, tags) + `##` sections for the text fields. Pure functions (take a record, return string) — easily unit-tested.
    - `buildSingleDocument(): Promise<string>` — concatenates all entities into one Markdown doc with `#` headings per section.
    - `buildVaultZip(): Promise<Uint8Array>` — uses `jszip` to produce a folder structure `/Actions/<slug>.md`, `/Reviews/...`, `/Skills/...`, `/Journal/...`, `/Patterns/...`; returns the zip bytes. Filenames slugged from name/title/asset+date; deduped.
  - `app/api/export/route.ts`: `GET /api/export?mode=single|vault&type=all|action|review|skill|journal|pattern`. `mode=single` → `text/markdown` with `Content-Disposition: attachment; filename="investment-os.md"`. `mode=vault` → `application/zip`, `filename="investment-os-vault.zip"`. (For MVP, `mode=single` honors `type` to scope; `mode=vault` always exports the full vault.)

- [ ] **Step 1: Add `jszip`.** Run: `npm install jszip` and `npm install -D @types/jszip` (jszip ships its own types in recent versions; install `@types/jszip` only if `tsc` complains). Verify `npm test` still green after install.

- [ ] **Step 2: Write `tests/export/markdown.test.ts`** — `actionToMarkdown` includes the asset name + frontmatter `type: action`; `journalToMarkdown` includes the title and a `## Market View` section when present; `buildVaultZip()` returns bytes and, when unzipped (use `JSZip.loadAsync`), contains a `Journal/` entry for a seeded journal and an `Actions/` entry for a seeded action. Seed minimal rows; reset in `beforeEach`. FAIL.

- [ ] **Step 3: Implement `lib/export/markdown.ts`** then `app/api/export/route.ts`.

- [ ] **Step 4: Run → PASS.** `npm test -- tests/export/markdown.test.ts`. `npx tsc --noEmit` clean.

- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: Markdown/Obsidian export (single doc + vault zip)"`

---

### Task 9: Export UI, README, final verification

**Files:**

- Create: `app/export/page.tsx` (or an export panel on `/settings` — pick one; a dedicated `/export` page is cleaner) with buttons linking to `/api/export?mode=single` and `/api/export?mode=vault`, plus per-type single-doc links. Add an "Export" link to `app/components/Nav.tsx`.
- Modify: `README.md` (move Journal / Pattern Engine / Markdown export from roadmap to "built"; update the roadmap so V1.5 is done and V2 is next)
- Test: full suite + manual

**Interfaces:**

- Consumes: `/api/export`.
- Produces: a simple export page (download buttons; brief explanation that these are read-only Obsidian-style exports). Nav gains an "Export" entry. README accurately reflects V1.5 shipped.

- [ ] **Step 1: Implement `app/export/page.tsx`** + Nav link. (Download links are plain `<a href>` to the API — no fetch needed; client interactivity minimal.)
- [ ] **Step 2: Update `README.md`** — V1.5 features now built (Journal, Pattern Engine with rule registry + AI suggestions, Markdown/Obsidian export); add `jszip` to stack; refresh the roadmap (V1 ✓, V1.5 ✓, V2 next).
- [ ] **Step 3: Run full `npm test`** → all green. **`npx tsc --noEmit`** → 0 errors. **`npm run build`** → clean.
- [ ] **Step 4: Manual smoke** — `npm run dev`; verify `/journal` (create + summarize), `/patterns` (recompute), `/export` (download single + vault), and the cockpit Today's Focus / Top Mistakes now populate after reviewing a losing action — all with no API key.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: export UI + README V1.5 update + final verification"`

---

## Self-Review

**Spec coverage (V1.5):** Investment Journal entity+fields (T1), journal AI summarize (T2), journal API (T3), journal UI (T4); Mistake Pattern Engine entity is pre-existing, rule registry with all six named rules + recompute (T5), AI-suggested novel patterns + automatic detection after each review (T6), Patterns ranking UI + cockpit Top Mistakes/Today's Focus wiring (T7); Markdown export for actions/reviews/skills/journals/patterns with single-document and Obsidian-folder vault `.zip` modes (T8), export UI + docs (T9). Search already supports `mistakePatternKey` (V1) so pattern-filtered search works once rows exist.

**Placeholder scan:** Non-UI tasks (1–3, 5, 6, 8) carry full code or exact interfaces/code. UI tasks (4, 7, 9) specify exact files, the API each calls, the shared components reused, and a component test — implementation described concretely against the established V1 UI pattern.

**Type consistency:** `JournalInput/JournalInputT` defined in T1, consumed in T3/T4. `summarizeJournal` + `JournalForAI` defined in T2, consumed in T3/T4. `PatternRule/RULES/recomputePatterns` defined in T5, consumed in T6/T7. `suggestPatterns` + `PatternSuggestionsSchema` in T6. Export functions in T8 consumed by T9. The two new `AIProvider` methods (`summarizeJournal`, `suggestPatterns`) are added to the interface in T2 and T6 respectively — each task that touches the interface implements BOTH providers, so `tsc` stays at 0 (called out in the relevant task steps).
