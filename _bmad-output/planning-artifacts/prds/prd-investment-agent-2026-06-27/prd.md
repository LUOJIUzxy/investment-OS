---
title: "Investment OS V1.1 — Discuss with Agent"
status: final
created: 2026-06-27
updated: 2026-06-27
owner: Phoebe
---

# PRD: Investment OS V1.1 — Discuss with Agent

## 0. Document Purpose

Defines the V1.1 evolution of Investment OS from a form-based investment journal into a
**conversation-first** personal investment learning system. Scope is V1.1 only; V1.2 and V1.3
are captured as roadmap (Section 5 / 10). Drives the downstream BMAD architecture → epics/stories →
dev-story cycle.

## 1. Vision

Investment OS becomes a **conversation-first personal investment second brain**. The primary way to
grow the system is to _talk_ with a calm, rational investment coach about reflections, mental models,
mistakes, and decisions — and let the agent **distill** that raw experience into structured, evolving
knowledge (Insights, Skills, Principles, Patterns) that the user reviews before it is saved.

Existing form-based flows remain for precise input, but Action / Review / Journal / Skill / Insight /
MistakePattern increasingly become **knowledge objects the agent can create, link, and evolve from
conversation**.

**Guiding principle:** _Discuss with Agent is the main entrance of Investment OS._

The learning loop: **Experience → Knowledge Distillation → Decision Support → Better Future Experience.**

## 2. Target User

A single, self-directed investor (the product owner) managing a personal portfolio across A-shares,
US equities, and Web3, blending long-term value investing and short-term sentiment trading. Single
operator role; no multi-user, auth, or collaboration in scope. The user already records actions,
reviews, journals, skills, and runs decision checks (V1 + V1.5).

### 2.1 Jobs To Be Done

- **JTBD-1** — "When I have an investment reflection or realize a new mental model, I want to just
  _talk it through_ with a coach, so I don't have to pre-classify it as a journal/insight/skill."
- **JTBD-2** — "When a conversation produces something worth keeping, I want the agent to extract
  candidate knowledge objects I can review and save, so raw thinking becomes durable structure."
- **JTBD-3** — "When I revisit my thinking, I want to reopen past conversations and see the Insights
  they produced, so my understanding compounds over time."

### 2.2 Non-Users (v1)

No multi-user/teams, no advisory clients. The agent is a _coach for the owner_, not an advisor for
third parties.

### 2.3 Key User Journey

**UJ-1 — Reflect → Distill → Save (named protagonist: Phoebe).**

1. Phoebe opens the dashboard; the primary CTA is **Discuss with Agent**.
2. She starts a new conversation and types a free-form reflection (e.g. her deeper understanding of
   why compounding requires _not interrupting the process_).
3. The agent responds as a calm coach: acknowledges, separates observation vs. insight vs. principle
   vs. possible skill, asks a clarifying question only if useful — never generic advice, never
   buy/sell calls.
4. When meaningful signal exists, the agent surfaces a **Distill Knowledge** affordance.
5. Phoebe clicks it; the system shows extracted candidates grouped by type (Insight / Skill /
   Principle-as-roadmap-note / Journal / Action / Review / MistakePattern).
6. She accepts, edits, or discards each candidate. Accepted candidates are saved and **linked back
   to the source conversation**.
7. The new Insight appears under **Latest Insights** on the dashboard.

## 3. Glossary

- **Conversation** — a persisted chat thread between the user and the coach (Experience layer).
- **ConversationMessage** — one message in a thread (USER | ASSISTANT | SYSTEM).
- **InvestmentInsight** — a distilled mental model / belief / cognitive upgrade (Knowledge layer);
  more abstract than a Skill. Has `source` and `status`.
- **Distillation** — agent analysis of a conversation that emits reviewable knowledge _candidates_
  (drafts), never auto-saved.
- **Candidate / Draft** — a proposed knowledge object awaiting user accept/edit/discard.
- **Three-layer model** — Experience → Knowledge → Decision (see Vision).

## 4. Features

Features group globally-numbered Functional Requirements (FR-N). Capabilities only; technical "how"
lives in the architecture doc.

### 4.1 Discuss with Agent (`/discuss`)

The primary entry point: a thread-based chat with the investment coach.

- **FR-1** The app provides a `/discuss` route with a chat interface (message list + composer).
- **FR-2** Conversations are **thread-based** and **persisted locally** (all conversations and
  messages saved to the database).
- **FR-3** The user can **start a new conversation**, **reopen any previous conversation** from a
  list/sidebar ordered by most-recent activity, and **delete a conversation** (with confirm; deleting
  a conversation does NOT delete knowledge objects distilled from it — those keep their backlink id,
  which the UI renders as "source conversation deleted"). The list shows a considered **empty state**
  when no conversations exist ("Start your first conversation").
- **FR-4** A conversation **title is auto-generated**: deterministically from the first user message
  (truncated, offline-safe) on creation; when `ANTHROPIC_API_KEY` is set, the title MAY be upgraded to
  a short AI-derived summary after the first exchange. The user can always **rename** it. (Resolves OQ-1.)
- **FR-5** Messages **render Markdown** (assistant and user).
- **FR-6** The agent responds as a **calm, rational, risk-aware investment coach**: reflection,
  decision discipline, and knowledge distillation. Tone is qualitative, but the **verifiable
  guardrail** (testable, per NFR-2/SM-3) is absolute: **never direct buy/sell advice, never price
  predictions, never encourage gambling/leverage-misuse/impulsive trading** — enforced in the system
  prompt and asserted by tests, inheriting the existing constraints.
- **FR-7** Free-form chat requires `ANTHROPIC_API_KEY`. When unset, `/discuss` shows a clear in-UI
  notice that chat needs a key, and **disables message sending** while keeping the rest of the page
  (history, Distill) usable.
- **FR-8** Each new user/assistant message is persisted as it is created; reopening a conversation
  restores the full message history.

### 4.2 Knowledge Distillation

Turn a conversation into reviewable structured knowledge.

- **FR-9** A **Distill Knowledge** action is available on a conversation; the agent analyzes the
  thread and returns candidates grouped by type. To bound cost/context, distillation operates over a
  **capped window** (a configurable max number of most-recent messages / token budget); when a thread
  exceeds the cap, the most-recent window is used and the UI notes that older messages were not
  included. If the AI call errors or returns invalid output, the system **degrades to the rule-based
  fallback (FR-14) and tells the user** it used the offline distiller (never a silent swap).
- **FR-10** Distillation can produce candidates for these types, each with an explicit handling rule
  so a builder is not left guessing:
  - **InvestmentInsight**, **InvestmentSkill**, **InvestmentJournal**, **MistakePattern** — saved
    directly as new objects when accepted (these are content-shaped; their required fields are just
    title/text, which the candidate supplies).
  - **InvestmentAction** / **InvestmentReview** — these entities have strict required fields
    (asset/market/actionType/strategyType/time for Action; actionId for Review) that a conversation
    rarely supplies completely. So an accepted Action/Review candidate does **not** write the DB
    directly; it **pre-fills the existing Record/Review form** (carrying the `conversationId`), where
    the user completes required fields and the existing form validation applies. (Reuses V1 forms;
    avoids a parallel, under-validated write path.)
  - **InvestmentPrinciple suggestions** — the Principle entity is V1.2, so a principle suggestion is
    shown with a **"Save as Insight"** affordance (creates an Insight with `source = CONVERSATION`,
    seeding title/content from the suggestion). No dead-end read-only text. (Resolves OQ-3.)
- **FR-11** Distillation returns a **conversation summary** and, where relevant, **suggested links**
  and **suggested updates to existing knowledge**. In V1.1 these are not auto-applied, but each is
  **actionable, not a dead end**: a suggested link renders the related object as a clickable reference
  (`/insights/[id]`, `/actions/[id]`, etc.); a suggested update (e.g. "Insight #7 → CONFIRM") renders
  a link to that object's **edit/detail page** where the user can apply it manually. (Auto-applying
  updates is V1.2.)
- **FR-12** The agent **never auto-saves**. The UI shows candidates grouped by type; the user can
  **accept, edit, or discard** each candidate independently. Edits are field-level on the candidate
  (e.g. title, content, confidence, status, tags). **On accept, the candidate is validated with the
  same Zod schema as manual creation of that object**; an invalid candidate (empty required field,
  out-of-range confidence) is **blocked with an inline message**, never silently saved.
- **FR-13** Accepted candidates are **saved to the database** and **linked back to the source
  conversation** (the saved object records the originating `conversationId`). To avoid duplicate
  knowledge, the **distillation context includes recent/related existing Insights** (so the agent
  avoids re-proposing what already exists); when a candidate strongly overlaps an existing Insight,
  the UI surfaces the existing one and offers **"link to existing" instead of creating a duplicate**.
- **FR-14** `distillConversation()` has a **deterministic rule-based fallback** so candidate
  extraction works with **no API key** (heuristic insight/journal extraction; conservative — prefers
  fewer, higher-signal candidates over noise).
- **FR-15** Distillation only **suggests saving when there is meaningful signal**; a low-signal
  conversation yields an empty/near-empty candidate set with a calm "nothing substantial to distill
  yet" message rather than fabricated advice.

### 4.3 InvestmentInsight entity & views

The first new Knowledge-layer object.

- **FR-16** Introduce an **InvestmentInsight** entity: `title`, `content`, `source`
  (CONVERSATION | TRADE_REVIEW | JOURNAL | READING | MARKET_OBSERVATION | MANUAL), `status`
  (DRAFT | GROWING | CONFIRMED | DEPRECATED), optional `confidence` (1–5), `tags`, and relation id
  arrays (`relatedActionIds`, `relatedReviewIds`, `relatedJournalIds`, `relatedSkillIds`,
  **`relatedInsightIds`** (insight↔insight links, used for the dedup/"link to existing" path in FR-13),
  `relatedConversationIds`, and `relatedPrincipleIds` **reserved for V1.2** — the field exists for
  forward-compat but nothing populates it until the Principle entity ships), `createdAt`, `updatedAt`.
- **FR-17** Provide routes **`/insights`** (list, filterable) and **`/insights/[id]`** (detail). The
  list has a considered empty state ("No insights yet — distill one from a conversation, or add one
  manually").
- **FR-18** Insights can be **created from distillation** (FR-13), **manually** (`source = MANUAL`),
  **edited** (title/content/status/confidence/tags), and **deleted** (with confirm). Status can be
  advanced (DRAFT → GROWING → CONFIRMED) or set to DEPRECATED.
- **FR-19** The Insight detail view shows its **source**, **status**, **confidence**, **tags**, and
  **links** to related objects (conversations, skills, actions, reviews) where present.

### 4.4 Dashboard & Navigation updates

Reprioritize the cockpit around conversation and knowledge growth.

- **FR-20** **Discuss with Agent** becomes the **primary dashboard CTA**. Quick-action priority:
  1. Discuss, 2) Decision Check, 3) Record Action, 4) Review Action, 5) Write Journal, 6) Browse Skills.
- **FR-21** Add a **Latest Insights** dashboard section showing, per insight: title, status,
  confidence, source, related skills (and principles once V1.2 ships) where present, and last updated.
- **FR-22** Add **Discuss** and **Insights** to the primary navigation (full target nav, with
  Principles/Patterns where they exist: Dashboard, Discuss, Decision Check, Actions, Reviews,
  Journal, Insights, Skills, Patterns, Search, Settings — Principles added in V1.2).

## 5. Non-Goals (Explicit)

- **InvestmentPrinciple as a persisted entity, `/principles` routes** — **V1.2.** (V1.1 may _surface_
  principle suggestions during distillation but does not store a Principle object.)
- **Auto-applying `updatesToExistingKnowledge`** (APPEND/REVISE/DEPRECATE/CONFIRM mutations to existing
  Insights/Skills/Patterns) — **V1.2.** V1.1 surfaces each suggestion as a link to the target object's
  edit/detail page so the user can apply it manually (FR-11) — actionable, not a dead end.
- **Cross-object search over conversations/insights**, and search filters by status/source/confidence
  — **V1.2.** (V1.1 keeps the existing V1 search; Insight list has its own simple filters.)
- **Weekly reflection generation, richer mistake-pattern extraction from chat, skill evolution from
  conversation** — **V1.3.**
- **Streaming chat responses** — out of scope for V1.1 (request/response is acceptable; may revisit).
- **Vector/RAG retrieval** — out of scope; interfaces stay RAG-ready but implementation is keyword-based.
- No real trading, brokerage, price prediction, or direct buy/sell — unchanged product constraint.

## 6. MVP Scope (V1.1)

### 6.1 In Scope

`/discuss` chat (FR-1–8) · Conversation + ConversationMessage persistence · distillConversation() with
offline fallback + distill-review UI (FR-9–15) · InvestmentInsight entity + `/insights` + `/insights/[id]`
(FR-16–19) · dashboard CTA reprioritization + Latest Insights + Discuss/Insights nav (FR-20–22).

### 6.2 Out of Scope for MVP

Everything in Section 5.

## 7. Success Metrics

- **SM-1 (primary)** — Knowledge growth: a conversation can be reliably distilled into ≥1 accepted
  Insight; over a week of normal use, the count of CONFIRMED/GROWING Insights increases. _Counter-metric:_
  candidate **acceptance rate** stays healthy (low-signal noise would show as many discarded candidates).
- **SM-2** — Engagement shift: Discuss is the most-used entry point (used at least as often as the
  form-based Record/Review flows).
- **SM-3** — Trust/safety: zero direct buy/sell or price-prediction outputs (constraint holds in
  prompts, fallback strings, and UI copy — verified by tests, as in V1/V1.5).

## 8. Open Questions

- **OQ-1 (RESOLVED, FR-4)** Title = deterministic first-message-derived on creation; AI-upgraded when
  a key is set. User can rename.
- **OQ-2 (RESOLVED, assumption confirmed)** Distillation is **explicit-click only** in V1.1
  (predictable, cheap); auto-distill-after-N-messages is a possible later enhancement.
- **OQ-3 (RESOLVED, FR-10)** Principle suggestions render with a **"Save as Insight"** affordance
  (`source = CONVERSATION`), not read-only text — actionable without the V1.2 Principle entity.

## 9. Assumptions Index

- `[ASSUMPTION]` Single-user, local SQLite persistence (consistent with V1/V1.5); no auth.
- `[ASSUMPTION]` Chat is request/response (no streaming) for V1.1.
- `[ASSUMPTION]` Distillation is explicit (user-triggered), conservative, and never auto-saves.
- `[ASSUMPTION]` Principle suggestions surface in V1.1 as "Save as Insight"; the Principle entity
  persists only in V1.2.
- `[ASSUMPTION]` `updatesToExistingKnowledge` / `suggestedLinks` are not auto-applied in V1.1 but render
  as actionable links to the target object (manual apply); auto-apply is V1.2.
- `[ASSUMPTION]` Distillation runs over a capped most-recent-message window; long threads are truncated
  with a UI note rather than failing.

## 10. Cross-Cutting Quality & Constraints (NFRs)

- **NFR-1 (Offline integrity)** The whole app remains usable with no API key: only free-form _chat
  sending_ is gated; history, distillation (rule-based), Insights, and all V1/V1.5 features work offline.
- **NFR-2 (Safety/tone)** All new prompts, fallback strings, and UI copy obey the existing coach
  constraints: calm, objective, risk-aware; never buy/sell, never price prediction, never encourage
  gambling/leverage-misuse/impulsive trading. The Anthropic path must degrade to the fallback on any
  error/validation failure (as with existing AI methods).
- **NFR-3 (Data integrity)** Relation id arrays persist as JSON-string columns parsed defensively
  (consistent with existing repos); conversations/messages and the conversation↔knowledge backlinks
  survive reopen. Distillation output validated with Zod; malformed model output → fallback.
- **NFR-4 (Consistency)** New UI reuses existing shared components (Field/Card/TrafficLight/client);
  new routes guard request bodies (400 on malformed) and Zod-validate; tests follow the existing
  Vitest patterns; `tsc` stays at 0 errors and `npm run build` stays clean.
- **NFR-5 (RAG-readiness)** Conversation/message and Insight storage and any retrieval used by
  distillation context sit behind stable interfaces so a vector backend can replace internals later.
- **NFR-6 (Resource bounds)** Distillation is bounded: a configurable max-message/token window per
  call (FR-9), so long threads stay within model limits and cost is predictable. Truncation is
  surfaced to the user, never silent.

## 11. Roadmap (post-V1.1, informational)

- **V1.2** — InvestmentPrinciple entity + `/principles`; apply update-existing-knowledge flow;
  linking across insights/principles/skills/conversations; cross-object search (conversations, insights)
  with status/source/confidence filters; export of Conversations/Insights/Principles.
- **V1.3** — richer mistake-pattern extraction from chat; skill evolution from conversation; weekly
  reflection generation.
