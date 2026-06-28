---
stepsCompleted: ["step-01", "step-02", "step-03"]
inputDocuments:
  - _bmad-output/planning-artifacts/prds/prd-investment-agent-2026-06-27/prd.md
  - _bmad-output/planning-artifacts/architecture/architecture-investment-agent-2026-06-27/ARCHITECTURE-SPINE.md
---

# Investment OS V1.1 (Discuss with Agent) - Epic Breakdown

## Overview

Decomposes V1.1 (conversation-first knowledge distillation) into epics and TDD-sized stories for
`bmad-dev-story`. Brownfield: extends the existing Next.js 15 + Prisma/SQLite app. Every story follows
the architecture spine ADs (AD-5…AD-12, inherited AD-A…AD-E) and existing codebase conventions
(repos in `lib/storage`, Zod in `lib/types`, `AIProvider` + fallback, `readJsonBody`+Zod route guards,
shared UI, Vitest). No UX design contract (bmad-ux not run); UI stories reuse existing shared components.

## Requirements Inventory

### Functional Requirements (from PRD)

- **FR-1** `/discuss` route with chat UI (message list + composer).
- **FR-2** Conversations thread-based + persisted locally.
- **FR-3** Start new / reopen / delete conversation; list by recency; empty state. Deleting a
  conversation does not delete distilled knowledge.
- **FR-4** Title auto-generated (deterministic first-message; AI-upgrade when key set); renameable.
- **FR-5** Messages render Markdown.
- **FR-6** Calm coach tone; never buy/sell or price predictions (testable guardrail).
- **FR-7** Chat requires `ANTHROPIC_API_KEY`; when unset, notice + disabled send; rest of page usable.
- **FR-8** Each message persisted as created; reopen restores full history.
- **FR-9** "Distill Knowledge" action over a capped window; AI error → fallback with user notice.
- **FR-10** Candidates for Insight/Skill/Journal/Pattern (direct) + Action/Review (→ forms) + Principle
  suggestion (→ "Save as Insight").
- **FR-11** Returns summary + suggested links + suggested updates; in V1.1 these render as actionable
  links (not auto-applied).
- **FR-12** Never auto-saves; accept/edit/discard per candidate; accept re-validates with the entity's Zod.
- **FR-13** Accepted candidates saved + linked back to the source conversation; near-dup → link to existing.
- **FR-14** `distillConversation()` has a deterministic offline fallback.
- **FR-15** Suggests saving only on meaningful signal; low-signal → calm empty result.
- **FR-16** `InvestmentInsight` entity (title, content, source, status, confidence?, tags, relation arrays).
- **FR-17** `/insights` (list, filterable) + `/insights/[id]` (detail); empty state.
- **FR-18** Insight created from distillation / manually; edited; deleted; status transitions.
- **FR-19** Insight detail shows source/status/confidence/tags/links.
- **FR-20** Discuss = primary dashboard CTA; quick-action priority Discuss→DecisionCheck→Record→Review→Journal→Skills.
- **FR-21** Latest Insights dashboard section (title, status, confidence, source, related, last updated).
- **FR-22** Discuss + Insights in primary nav.

### NonFunctional Requirements (from PRD)

- **NFR-1** Offline integrity: only chat _sending_ is key-gated; everything else works with no key.
- **NFR-2** Safety/tone enforced in prompts + fallback strings + UI copy; Anthropic degrades to fallback on error.
- **NFR-3** Data integrity: JSON-string relation columns parsed defensively; backlinks survive reopen; Zod-validated distill output.
- **NFR-4** Consistency: reuse shared components; route body guards (400) + Zod; `tsc` 0; build clean.
- **NFR-5** RAG-readiness: storage + distillation-context retrieval behind stable interfaces.
- **NFR-6** Resource bounds: capped distillation window; truncation surfaced, never silent.

### Additional Requirements (from Architecture Spine)

- **AD-5** Chat hard-refuses without a key → HTTP **503 `{ error: "api_key_required" }`** (not fallback). Distill uses `getProvider()` normally.
- **AD-6** `distillConversation()` returns drafts only; persistence only on user accept via repos + same Zod.
- **AD-7** Content candidates save direct; Action → `/actions/new?prefill…&conversationId`; Review → `/reviews/[actionId]?prefill…` (only when it targets an existing action, else downgraded); mechanism = **URL query params**; Record/Review forms gain prefill-read.
- **AD-8** Knowledge object is the sole source of truth for the link; `Conversation` has **no** knowledge columns; deleting a conversation never cascades.
- **AD-9** New entities follow storage pattern; `ConversationMessage.role` enum-as-string, ordered by `createdAt`; Insight relation arrays as JSON-string columns (incl. `relatedInsightIds`; `relatedPrincipleIds` reserved).
- **AD-10** `DISTILL_MESSAGE_WINDOW` const owned by `lib/ai/provider.ts`; `findRelatedInsights(seed)` in `lib/search`.
- **AD-11** Single `KnowledgeDistillationResult` + `DistillResultSchema`; both providers return the same shape; each `*Draft` ⊇ the target entity's input-Zod fields.
- **AD-12** Conversation title owned by the conversations repo.
- **Net-new dep:** `react-markdown` (assistant/user message rendering, FR-5). No other new deps.

### UX Design Requirements

None — no UX design contract for V1.1. UI stories reuse existing shared components (`Field`/`Card`/`TrafficLight`/`lib/client`) and the established calm aesthetic.

### FR Coverage Map

| FR / AD                                            | Epic.Story |
| -------------------------------------------------- | ---------- |
| FR-16, FR-2, AD-9, AD-8, AD-12 (schema)            | 1.1        |
| Zod inputs (AD-9)                                  | 1.2        |
| FR-2, FR-4, FR-8, AD-8, AD-12 (conversations repo) | 1.3        |
| FR-16, FR-18, NFR-3 (insights repo)                | 1.4        |
| FR-3 (conversation API)                            | 2.1        |
| FR-6, FR-7, FR-8, AD-5, NFR-1/2 (chat reply)       | 2.2        |
| FR-1, FR-3, FR-4, FR-5, FR-7 (discuss UI)          | 2.3        |
| FR-14, AD-11 (fallback distill + schema)           | 3.1        |
| FR-9, FR-15, NFR-2 (anthropic distill)             | 3.2        |
| AD-10, NFR-5 (retrieval + window)                  | 3.3        |
| FR-9, FR-11, AD-6 (distill API)                    | 3.4        |
| FR-10–13, FR-15, AD-6/7/8 (distill UI)             | 3.5        |
| AD-7 (form prefill)                                | 3.6        |
| FR-17, FR-18, FR-19 (insights API)                 | 4.1        |
| FR-17, FR-18, FR-19 (insights UI)                  | 4.2        |
| FR-21 (dashboard aggregation)                      | 5.1        |
| FR-20, FR-21, FR-22 (dashboard + nav)              | 5.2        |

## Epic List

1. **Epic 1 — Conversation & Insight data foundation** (schema, Zod, repos)
2. **Epic 2 — Discuss with Agent chat** (`/discuss`, chat API with key-gating, persistence)
3. **Epic 3 — Knowledge distillation** (provider method + fallback, distill API + review UI, candidate routing)
4. **Epic 4 — Insights views** (`/insights` list + detail, manual CRUD)
5. **Epic 5 — Cockpit & navigation** (Discuss CTA, Latest Insights, nav)

Dependency order: Epic 1 → (2, 4) → 3 → 5. Epic 3 depends on Epics 1, 2, 4 (uses insights repo for dedup and routes to forms). Epic 5 last.

---

## Epic 1: Conversation & Insight data foundation

Establish the persistence + validation spine: Prisma models, Zod input schemas, and repositories for
Conversation, ConversationMessage, and InvestmentInsight — following AD-8/AD-9/AD-12 so every later
epic builds on a consistent data layer.

### Story 1.1: Prisma models for Conversation, ConversationMessage, InvestmentInsight

As a developer,
I want the three new Prisma models added to the schema,
So that conversations, messages, and insights can be persisted alongside existing entities.

**Acceptance Criteria:**

**Given** the existing `prisma/schema.prisma`
**When** the models are added
**Then** `Conversation` has id, title?, summary?, tags (m:n), createdAt, updatedAt and **no
knowledge-relation columns** (AD-8); `ConversationMessage` has id, conversationId→Conversation, role
(String: USER|ASSISTANT|SYSTEM), content, createdAt; `InvestmentInsight` has id, title, content,
source (String enum), status (String enum, default DRAFT), confidence? (Int), tags (m:n), the relation-id
**JSON-string** columns `relatedActionIds/relatedReviewIds/relatedJournalIds/relatedSkillIds/relatedInsightIds/relatedConversationIds`
(default "[]") and `relatedPrincipleIds` (reserved, default "[]"), createdAt, updatedAt.
**And** `npx prisma db push` succeeds and a connectivity test reads each new table (mirrors `tests/storage/prisma.test.ts`).
**And** existing tables/relations are unchanged; `tsc` 0 errors.

### Story 1.2: Zod input schemas (ConversationInput, MessageInput, InsightInput)

As a developer,
I want Zod input schemas in `lib/types.ts`,
So that routes and repos validate new-entity input consistently with existing entities.

**Acceptance Criteria:**

**Given** the new enums (`INSIGHT_SOURCES`, `INSIGHT_STATUSES`, `MESSAGE_ROLES`)
**When** the schemas are added
**Then** `InsightInput` requires title+content, validates source ∈ sources, status ∈ statuses (default DRAFT),
confidence int 1–5 optional, tags optional, relation arrays optional string[]; `MessageInput` requires
role ∈ roles + content; `ConversationInput` allows title? + tags?.
**And** unit tests assert valid input parses and invalid enum/confidence is rejected (mirrors `tests/types.test.ts`).

### Story 1.3: Conversations repository

As a developer,
I want a `lib/storage/conversations.ts` repository,
So that conversation threads and messages persist with title generation and orphan-tolerant deletes.

**Acceptance Criteria:**

**Given** the schema + Zod from 1.1/1.2
**When** the repo is implemented
**Then** it exports `createConversation`, `getConversation`, `listConversations` (recency desc),
`updateConversation`, `deleteConversation`, `appendMessage(conversationId, MessageInput)`,
`listMessages(conversationId)` (ordered by createdAt); title is **deterministically derived from the
first user message** on first append when unset (AD-12), updatable via `updateConversation`.
**And** `deleteConversation` removes the conversation + its messages but **does not** touch knowledge objects (AD-8).
**And** repo tests cover create+message round-trip, recency ordering, first-message title derivation, and delete-keeps-insights (mirrors `tests/storage/repositories.test.ts`).

### Story 1.4: Insights repository

As a developer,
I want a `lib/storage/insights.ts` repository,
So that insights persist with JSON-string relation arrays and list filtering.

**Acceptance Criteria:**

**Given** the schema + `InsightInput`
**When** the repo is implemented
**Then** it exports `createInsight`, `getInsight`, `listInsights(filter?)`, `updateInsight`,
`deleteInsight`; relation-id arrays serialize/deserialize via `lib/storage/json.ts`; `listInsights`
supports filtering by status/source/tag and orders by updatedAt desc.
**And** tests cover create/get round-trip with relation arrays, status filter, and JSON round-trip of relation ids.

---

## Epic 2: Discuss with Agent chat

Deliver the primary entry point: persisted thread-based chat with the coach, with the AD-5 key-gating
contract and a calm, markdown-rendered UI.

### Story 2.1: Conversation REST API

As a user,
I want conversation list/create/get/rename/delete endpoints,
So that the chat UI can manage threads.

**Acceptance Criteria:**

**Given** the conversations repo
**When** the routes are added under `app/api/conversations`
**Then** `GET` lists (recency), `POST` creates (Zod `ConversationInput`), `GET/PATCH/DELETE [id]`
read/rename/delete; all mutating handlers use `readJsonBody` (400 on malformed) + Zod (AD-D).
**And** route tests assert list/create/rename/delete and 400 on malformed body (mirrors `tests/api/routes.test.ts`).

### Story 2.2: Chat reply endpoint with key-gating

As a user,
I want to send a message and get a coach reply,
So that I can discuss investment thinking — but only when an API key is configured.

**Acceptance Criteria:**

**Given** `AnthropicProvider` gains a chat-reply path using `SYSTEM_TONE` (no buy/sell, no price prediction)
**When** `POST /api/conversations/[id]/messages` is called with a user message
**Then** if `ANTHROPIC_API_KEY` is **unset**, it returns **HTTP 503 `{ error: "api_key_required" }`** and
persists nothing new beyond the user message policy defined here (AD-5); if set, it persists the user
message, calls Claude, persists the assistant message, and returns it.
**And** the endpoint never routes chat through `FallbackProvider`.
**And** tests assert: no-key → 503 with the exact body; with a mocked SDK → user+assistant messages persisted and returned; a buy/sell/price-prediction absence assertion on the system prompt.

### Story 2.3: `/discuss` chat UI

As a user,
I want a chat page with a thread sidebar and a composer,
So that I can hold and revisit conversations.

**Acceptance Criteria:**

**Given** the conversation + messages APIs
**When** I open `/discuss`
**Then** a sidebar lists conversations (recency) with new/reopen/delete and an empty state; the main
panel renders messages with **Markdown** (`react-markdown`); the composer sends via the messages API.
**And** when no API key is set, the composer shows a **notice and disables sending** (AD-5) while
history and the rest of the page stay usable (NFR-1).
**And** a component test (mocked fetch) covers: messages render, empty title path, no-key notice + disabled send, and a successful send appends the assistant reply.

---

## Epic 3: Knowledge distillation

Turn a conversation into reviewable structured knowledge: the provider method + fallback (AD-11), the
distill API (AD-6), the review UI with candidate routing (AD-7) and link-back (AD-8), and the dedup
retrieval (AD-10).

### Story 3.1: `KnowledgeDistillationResult` contract + FallbackProvider.distillConversation

As a developer,
I want the distillation result type + Zod + a deterministic fallback,
So that distillation works offline and every consumer shares one shape (AD-11).

**Acceptance Criteria:**

**Given** `lib/ai/provider.ts`
**When** the contract is added
**Then** `KnowledgeDistillationResult` + `DistillResultSchema` are defined with the AD-11 top-level shape;
each `*Draft` ⊇ its target entity's input-Zod fields; `AIProvider` gains `distillConversation(conversation, existingContext)` (7th method).
**And** `FallbackProvider.distillConversation` returns a value that **passes `DistillResultSchema`**:
conservative heuristic Insight/Journal candidates from message text, empty arrays when low-signal, never a divergent shape.
**And** fallback tests assert: schema-valid output, ≥1 insight candidate on a substantive reflection, empty/near-empty on low-signal, and no buy/sell/price-prediction strings.

### Story 3.2: AnthropicProvider.distillConversation + prompt

As a user,
I want AI-powered distillation when a key is set,
So that candidates are higher quality, with a safe fallback.

**Acceptance Criteria:**

**Given** `lib/prompts/distill.ts` `buildDistillPrompt` (embeds the existing tone constraints)
**When** `AnthropicProvider.distillConversation` runs
**Then** it calls `claude-opus-4-8`, validates with `DistillResultSchema`, and **delegates to the
FallbackProvider on any error/validation failure** (NFR-2), surfacing that it used the offline distiller.
**And** tests (mocked SDK) assert: valid response parsed; SDK-throw and malformed-JSON both fall back to a schema-valid result.

### Story 3.3: Distillation retrieval + window constant

As a developer,
I want a bounded window and a dedup-context retriever,
So that distillation stays within limits and avoids duplicate insights (AD-10, FR-13).

**Acceptance Criteria:**

**Given** `lib/ai/provider.ts` and `lib/search`
**When** added
**Then** `DISTILL_MESSAGE_WINDOW` is a single exported const in `lib/ai/provider.ts` imported by both
provider and route; `findRelatedInsights(seed)` in `lib/search` returns existing insights overlapping
the conversation (keyword-based, RAG-swappable).
**And** tests cover `findRelatedInsights` returns overlapping insights and excludes unrelated ones.

### Story 3.4: Distill API

As a user,
I want a "Distill Knowledge" endpoint,
So that a conversation produces reviewable candidates.

**Acceptance Criteria:**

**Given** the provider + retrieval
**When** `POST /api/distill` is called with a `conversationId`
**Then** it loads the conversation (capped to `DISTILL_MESSAGE_WINDOW`, noting truncation), builds
`existingContext` (related insights/skills/etc. via the stable interface), calls
`getProvider().distillConversation`, and returns the `KnowledgeDistillationResult` — **persisting nothing** (AD-6).
**And** route tests (FallbackProvider, no key) assert a schema-valid result and that no rows are written.

### Story 3.5: Distill-review UI

As a user,
I want to review candidates and accept/edit/discard each,
So that I control what becomes durable knowledge.

**Acceptance Criteria:**

**Given** a distillation result
**When** I open the distill panel on a conversation
**Then** candidates are grouped by type with summary; I can edit fields, discard, or accept each;
accepting a **content candidate** (Insight/Skill/Journal/Pattern) saves via its repo **re-validated by
the entity Zod** (invalid → inline-blocked, AD-6) and **links back** to the conversation (AD-8);
accepting an **Action/Review** candidate navigates to the pre-filled form via **URL query params** (AD-7);
a **principle suggestion** offers **"Save as Insight"**; `suggestedLinks`/`updates` render as **actionable links** (FR-11);
a near-duplicate insight offers **"link to existing"** instead of creating (FR-13).
**And** a component test (mocked fetch) covers: candidates render grouped, accept-insight posts to the insights API with `relatedConversationIds`, accept-action navigates with prefill params, and a low-signal result shows the calm empty state.

### Story 3.6: Record/Review form prefill from query params

As a user,
I want accepted Action/Review candidates to open the existing forms pre-filled,
So that strict entities are created through their validated forms (AD-7).

**Acceptance Criteria:**

**Given** `app/actions/new/page.tsx` and `app/reviews/[actionId]/page.tsx`
**When** opened with prefill + `conversationId` query params
**Then** the forms read the params and pre-fill the matching fields (unknown/extra params ignored);
on save the created object records the originating `conversationId`.
**And** a component test asserts the Record form pre-fills from query params and ignores unknown ones.

---

## Epic 4: Insights views

Make insights browsable and manually manageable.

### Story 4.1: Insights REST API

As a user,
I want insight list/create/get/edit/delete endpoints,
So that the UI and distillation can manage insights.

**Acceptance Criteria:**

**Given** the insights repo
**When** routes are added under `app/api/insights`
**Then** `GET` lists (with filters), `POST` creates (Zod `InsightInput`), `GET/PATCH/DELETE [id]`;
mutating handlers use `readJsonBody` + Zod (AD-D).
**And** route tests assert create/list/filter/edit/delete and 400 on malformed body.

### Story 4.2: `/insights` list + detail UI

As a user,
I want to browse and edit insights,
So that my distilled knowledge is visible and curatable.

**Acceptance Criteria:**

**Given** the insights API
**When** I open `/insights`
**Then** I see a filterable list (status/source/tag) with an empty state; `/insights/[id]` shows
title/content/source/status/confidence/tags and **links to related objects** (conversations, skills,
actions) where present; I can create (`source=MANUAL`), edit (incl. status transitions DRAFT→GROWING→CONFIRMED→DEPRECATED), and delete (confirm).
**And** a component test covers list render + empty state and a manual-create submit.

---

## Epic 5: Cockpit & navigation

Reprioritize the dashboard around conversation and knowledge growth.

### Story 5.1: Dashboard Latest Insights aggregation

As a developer,
I want `lib/dashboard.ts` to provide latest insights,
So that the cockpit can show knowledge growth.

**Acceptance Criteria:**

**Given** the insights repo
**When** `getDashboard()` is extended
**Then** it returns `latestInsights` (recent, latest-updated) each with title/status/confidence/source/related/lastUpdated.
**And** a dashboard test asserts latestInsights ordering and shape from seeded insights (mirrors `tests/dashboard.test.ts`).

### Story 5.2: Dashboard CTA + Latest Insights section + nav

As a user,
I want Discuss as the primary action and Insights visible,
So that the system steers me toward conversation-driven knowledge growth.

**Acceptance Criteria:**

**Given** the dashboard data + nav
**When** I open `/`
**Then** **Discuss with Agent** is the primary CTA and quick-actions follow the FR-20 priority; a
**Latest Insights** section renders (FR-21); the nav includes **Discuss** and **Insights** (FR-22).
**And** the cockpit continues to render existing sections (Today's Focus, Top Mistakes, etc.) unchanged.
