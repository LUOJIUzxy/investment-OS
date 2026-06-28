---
title: "Architecture Spine Review — Investment OS V1.1"
spine: ARCHITECTURE-SPINE.md
prd: prd-investment-agent-2026-06-27/prd.md
reviewer: rubric-check
date: 2026-06-28
---

# Architecture Spine Review — Investment OS V1.1

## Overall Verdict

**Strong.** The spine is well-structured, ratifies all confirmed brownfield conventions accurately (verified against `lib/ai/provider.ts`, `lib/ai/index.ts`, `lib/search/index.ts`, `lib/storage/*`, existing route patterns), covers every PRD FR and NFR at the correct feature altitude, and the five new ADs each have enforceable, precise rules that close real divergence points. One structural gap (FR-4 title generation, FR-11 distillation result shape) and one minor naming imprecision are the only meaningful findings; neither breaks the spine's usefulness as a build substrate.

---

## Findings by Severity

### MINOR (2)

#### M-1 — FR-4 title auto-generation is unaddressed

**Section:** Consistency Conventions / Deferred. **FR id:** FR-4.

FR-4 specifies two-phase title logic: deterministic truncation of the first user message on creation (offline-safe), optionally upgraded to an AI-derived short summary after the first exchange when a key is set, plus user rename. This is a non-trivial implementation decision — it touches the chat endpoint, the conversation repository, possibly a separate upgrade call, and the UI rename affordance.

The spine neither assigns this to an AD nor defers it explicitly. Deferred lists `streaming chat` and `vector/RAG` but not the title-upgrade step. A story author must invent the write path for the AI-derived upgrade (does it call `getProvider().summarizeConversation()`? a new method? the chat route?), which risks either a second uncontrolled AI call or a divergent write to the `Conversation` model outside the repo.

**Fix:** Add a sentence under Consistency Conventions: e.g. "Conversation title: created deterministically (first-message truncation, offline-safe) by `conversations.ts` on `createConversation`; when `ANTHROPIC_API_KEY` is set, the chat endpoint MAY call a lightweight title-upgrade method on `AIProvider` (returns a short string, falls back silently) and patch the title via `updateConversation`; rename is a PATCH to `/api/conversations/[id]` reusing `updateConversation`." Or explicitly defer the AI-upgrade step to stories with `[OPEN]`.

---

#### M-2 — KnowledgeDistillationResult shape is named but not pinned; FR-11 fields (suggestedLinks, updatesToExistingKnowledge, conversationSummary) are floating

**Section:** Consistency Conventions bullet 2; AD-6; AD-7. **FR ids:** FR-10, FR-11, FR-12, FR-13.

AD-6 states `distillConversation()` returns a "Zod-validated `KnowledgeDistillationResult` of candidate drafts." The Consistency Conventions add "`KnowledgeDistillationResult`, `InsightDraft`, etc. + `DistillResultSchema` Zod" as file-level placement notes. But the shape is nowhere fixed: the top-level fields that FR-11 requires — `conversationSummary`, `suggestedLinks` (each a clickable object ref), `updatesToExistingKnowledge` (each links to an edit page) — are present in the PRD but absent from the spine's type sketch.

The Deferred section lists "applying `updatesToExistingKnowledge` mutations" (V1.2) but FR-11 requires V1.1 to _surface_ these as actionable links, not to auto-apply them. The distinction between "surface as link" (V1.1, in scope) and "auto-apply mutations" (V1.2, deferred) is not stated in the spine. A story author could omit `suggestedLinks`/`updatesToExistingKnowledge` from `DistillResultSchema` entirely, treating both as V1.2 gaps, and the spine provides no contradiction.

The Principle-as-Insight workaround (FR-10, "Save as Insight" affordance for principle suggestions) is also absent; AD-7 only describes content-shaped vs. strict-shaped candidates without distinguishing the Principle case.

**Fix:** In the Consistency Conventions, add a schematic of `KnowledgeDistillationResult`'s top-level fields: `candidates[]`, `conversationSummary?`, `suggestedLinks[]` (rendered as clickable refs in V1.1), `updatesToExistingKnowledge[]` (rendered as links to edit pages in V1.1 — not auto-applied until V1.2). In AD-7, add a third case: "Principle suggestions are a `principleCandidate[]` sub-type rendered with a 'Save as Insight' affordance (`source = CONVERSATION`)."

---

### INFORMATIONAL (2)

#### I-1 — `readJsonBody` import path is `lib/api/json` not `lib/client`; AD-D groups them incorrectly

**Section:** AD-D (Inherited Invariants).

AD-D reads: "Mutating routes guard the body with `readJsonBody` (400 on malformed) **and** Zod-validate; shared UI = `Field`/`Card`/`TrafficLight`/`lib/client`." The parenthetical makes it look like `readJsonBody` is in `lib/client`. Actual codebase: `readJsonBody` is in `lib/api/json.ts`; `lib/client.ts` provides `getJSON`/`postJSON`/`patchJSON`/`deleteJSON` for client components. These are distinct modules with different responsibilities. The rule is correct in intent but a story author using it as a module reference may import from the wrong location.

No story impact as long as devs read the existing routes, but the imprecision is a minor maintenance hazard.

**Fix (optional):** Split the AD-D sentence: "Mutating routes guard the body with `readJsonBody` from `lib/api/json` (400 on malformed) and Zod-validate; shared UI = `Field`/`Card`/`TrafficLight`; client components fetch `/api` via `lib/client`."

---

#### I-2 — Operational envelope deferral is adequate but implicit

**Section:** Deferred, last sentence: "operational envelope unchanged: local dev, single SQLite file, single user."

This is correctly stated and adequate for V1.1. Confirming: no new runtime deps are introduced (the one candidate dep — Markdown renderer — is flagged with `[ASSUMPTION]`), no new environment variables beyond `ANTHROPIC_API_KEY` (already in use), no deployment changes. The spine's handling of operational concerns is appropriate for a feature-altitude brownfield spine on a single-user local app. Noting it here only for completeness of the checklist — not a gap.

---

## Checklist Summary

| Check                                                                           | Result                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fixes real divergence points for the story level; none missed (outside M-1/M-2) | Pass                                                                                                                                                                                                                                    |
| Every AD's Rule is enforceable and prevents its stated divergence               | Pass (AD-5 through AD-10 all clear)                                                                                                                                                                                                     |
| Deferred cannot let two units diverge                                           | Pass with caveat: M-2 (distillation result shape) could produce unit divergence if stories omit V1.1-required fields                                                                                                                    |
| Named tech verified-current and consistent                                      | Pass: `claude-opus-4-8` confirmed in `lib/ai/anthropic.ts:39`; `getProvider()` confirmed in `lib/ai/index.ts`; Prisma/SQLite/Next.js 15/Vitest all verified                                                                             |
| Ratifies not contradicts brownfield conventions                                 | Pass: AD-A through AD-E map accurately to existing code (`readJsonBody` from `lib/api/json`, one repo per entity, JSON-string arrays via `json.ts`, `lib/client` for client fetch) — minor naming grouping imprecision in AD-D (I-1)    |
| Covers PRD FR-1..22 and NFRs                                                    | Pass: all FR groups mapped; NFR-1 offline integrity via AD-5; NFR-2 safety via AD-E; NFR-3 data integrity via AD-9/AD-6; NFR-4 consistency via AD-A/D; NFR-5 RAG-readiness via AD-10; NFR-6 bounds via AD-10. FR-4 is the one gap (M-1) |
| Operational envelope — decided/deferred/open                                    | Pass: explicitly deferred as unchanged; adequate for this scope                                                                                                                                                                         |
