---
title: "Architecture Spine — Investment OS V1.1 (Discuss with Agent)"
status: final
created: 2026-06-28
updated: 2026-06-28
altitude: feature
scope: "V1.1 conversation-first slice — adds Conversation/Message/Insight + chat + distillation to the existing app"
---

# Architecture Spine — Investment OS V1.1 (Discuss with Agent)

Brownfield feature slice. This spine **ratifies the existing app's conventions** (Inherited Invariants)
and fixes only the **new invariants** V1.1 introduces. PRD:
`_bmad-output/planning-artifacts/prds/prd-investment-agent-2026-06-27/prd.md`.

## Design Paradigm

**Layered full-stack monolith on Next.js App Router**: thin HTTP route handlers and React components
sit on top of pure, testable `lib/` modules (storage repositories · AI provider · search). All
domain logic lives in `lib/`; routes/components orchestrate. The AI layer is a **provider interface
with a deterministic offline fallback**. V1.1 keeps this paradigm unchanged and adds one slice.

## Inherited Invariants (ADOPTED — binding, read from the existing codebase)

| Inherited                                                                                                                                                                                                                                                                                                                                                                                               | Source                  | Binds here                                          |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------- |
| **AD-A** Thin routes delegate to `lib/`; server components read storage directly, client components fetch `/api` via `lib/client.ts`                                                                                                                                                                                                                                                                    | existing app            | `/discuss`, `/insights`, distill UI, all new routes |
| **AD-B** AI behind the `AIProvider` interface (`lib/ai/provider.ts`); `getProvider()` (in **`lib/ai/index.ts`**) picks `AnthropicProvider`\|`FallbackProvider` by `ANTHROPIC_API_KEY`; **every** method has a deterministic fallback; Anthropic delegates to fallback on any error/Zod-fail; model `claude-opus-4-8`. Interface currently has **6** methods; V1.1 adds `distillConversation` as the 7th | `lib/ai`                | `distillConversation`, chat                         |
| **AD-C** Prisma/SQLite; **one repository module per entity** in `lib/storage`; relation-id arrays stored as **JSON-string columns** via `lib/storage/json.ts`; Zod input schemas in `lib/types.ts`                                                                                                                                                                                                      | existing app            | Conversation, Message, Insight                      |
| **AD-D** Mutating routes guard the body with `readJsonBody` (**`lib/api/json.ts`**, 400 on malformed) **and** Zod-validate; shared UI = `Field`/`Card`/`TrafficLight` + the `lib/client.ts` fetch helpers                                                                                                                                                                                               | existing app            | all new routes + UI                                 |
| **AD-E** Product safety: calm coach tone; **never** buy/sell advice or price predictions, in prompts, fallback strings, and UI copy — asserted by tests                                                                                                                                                                                                                                                 | `lib/prompts/system.ts` | chat + distill prompts/copy                         |

## Invariants & Rules (new to V1.1)

### AD-5 — Chat-key gating asymmetry

**Binds:** the chat endpoint and the distillation endpoint. **Prevents:** a keyless chat silently
returning canned/garbage text from the deterministic fallback (which cannot converse).
**Rule:** Free-form chat (user message → assistant reply) **requires `ANTHROPIC_API_KEY` and hard-refuses
when it is absent** — the chat endpoint returns **HTTP 503 with the pinned body `{ error: "api_key_required" }`**
(that exact discriminator, so the UI distinguishes "needs key" from a transient Anthropic outage), and
the `/discuss` UI keys off it to disable sending with a notice. Chat is **not** routed through
`FallbackProvider`. Distillation (`distillConversation`) **does** use `getProvider()` normally — its
fallback is legitimate.

### AD-6 — Distillation emits drafts; only the user persists

**Binds:** `AIProvider.distillConversation`, the distill API, the distill-review UI. **Prevents:**
auto-save and any DB write originating from the AI layer.
**Rule:** `distillConversation()` returns a **Zod-validated `KnowledgeDistillationResult`** of
**candidate drafts**. Nothing is persisted by the AI or the distill endpoint. Objects are written
**only** on an explicit per-candidate user _accept_, through the normal entity repositories, which
**re-validate with the same Zod schema as manual creation**. Invalid accepted candidates are
inline-blocked, never silently saved.

### AD-7 — Candidate→entity write routing

**Binds:** the distill-review UI accept handlers. **Prevents:** a second, under-validated write path
for strictly-shaped entities.
**Rule:** _Content-shaped_ candidates (Insight, Skill, Journal, MistakePattern) persist **directly**
via their repositories on accept. _Strict_ candidates do **not** write directly:

- **Action** candidate → accept **navigates to `/actions/new` with the draft fields + `conversationId`
  passed as URL query params**; the existing Record form is extended to **read those params and
  pre-fill** (the only change to an existing form). The form's own validation owns the write.
- **Review** candidate → a Review requires a target `actionId` (reviews live at `/reviews/[actionId]`,
  there is no standalone `/reviews/new`). So a Review candidate is actionable **only when it
  references an existing action**: accept → `/reviews/[actionId]?prefill...`. If it names no existing
  action, it is **downgraded to an Insight or Journal candidate** rather than offering a dead-end.
- **Principle** suggestion → "Save as Insight" (`source = CONVERSATION`), per AD-11/PRD FR-10.

Mechanism is pinned to **URL query params** (not a hidden draft store) so the distill UI and the
target forms cannot implement incompatible hand-offs.

### AD-8 — Backlink ownership & orphan tolerance

**Binds:** the new schema and conversation/insight delete behavior. **Prevents:** cascade data loss
and ambiguous ownership of the conversation↔knowledge link.
**Rule:** The **knowledge object is the single source of truth for the conversation↔knowledge link**
(`Insight.relatedConversationIds`, and a provenance `conversationId` on objects distilled from chat).
A `Conversation` schema carries **no** knowledge-relation columns at all (no `linkedInsightIds` etc.) —
forward lookups ("what did this conversation produce?") are computed by querying knowledge objects, not
stored on the conversation. This prevents two unsynchronized JSON columns tracking one relationship.
Deleting a Conversation **does not cascade-delete** distilled knowledge; dangling backlinks are
tolerated and the UI renders "source conversation deleted".

### AD-9 — New entities follow the adopted storage pattern

**Binds:** `prisma/schema.prisma`, `lib/storage`, `lib/types`. **Prevents:** divergent persistence
shapes between the new slice and the rest of the app.
**Rule:** `Conversation`, `ConversationMessage`, `InvestmentInsight` are Prisma models.
`ConversationMessage.role` is an **enum-as-string** (`USER|ASSISTANT|SYSTEM`), messages ordered by
`createdAt`. `InvestmentInsight` relation-id arrays (`relatedActionIds`, `relatedReviewIds`,
`relatedJournalIds`, `relatedSkillIds`, `relatedInsightIds`, `relatedConversationIds`;
`relatedPrincipleIds` reserved/empty until V1.2) are **JSON-string columns** via `json.ts`. New repos
`lib/storage/conversations.ts` + `lib/storage/insights.ts`; Zod in `lib/types.ts`; distill prompt
`lib/prompts/distill.ts`; selector unchanged (`getProvider`).

### AD-10 — Bounded, RAG-ready distillation context

**Binds:** `distillConversation` and its caller. **Prevents:** unbounded model calls and a hard-wired
retrieval that blocks a later vector backend.
**Rule:** Distillation runs over a **capped most-recent-message window**, governed by a **single
exported constant `DISTILL_MESSAGE_WINDOW` owned by `lib/ai/provider.ts`** and imported by both the
provider methods and the distill route (one owner — two builders cannot pick different values). The
"existing related Insights" context used for dedup is fetched through a **stable retrieval interface
`findRelatedInsights(seed)` in `lib/search`**, keyword-based now, vector-swappable later. Truncation
is surfaced to the user, never silent.

### AD-11 — `KnowledgeDistillationResult` is the one shared contract

**Binds:** `lib/ai/provider.ts` (the type + Zod), `AnthropicProvider` and `FallbackProvider` (both
return it), the distill route, and the distill-review UI. **Prevents:** the fallback and Anthropic
returning structurally incompatible shapes, and candidate fields that don't satisfy the target
entity's `Zod` on accept.
**Rule:** One `KnowledgeDistillationResult` type with a `DistillResultSchema` (Zod) is defined in
`lib/ai/provider.ts` and is the **sole** distillation contract. Pinned top-level shape (V1.1):
`{ conversationSummary: string; insights: InsightDraft[]; skills: SkillDraft[]; journals:
JournalDraft[]; mistakePatterns: MistakePatternDraft[]; actions: ActionDraft[]; reviews: ReviewDraft[];
suggestedLinks: LinkSuggestion[]; updatesToExistingKnowledge: UpdateSuggestion[] }`. Each `*Draft`
**carries exactly the fields the corresponding entity's existing input Zod requires** (e.g.
`InsightDraft` ⊇ `InsightInput` shape) so an accepted draft validates without remapping. `suggestedLinks`
and `updatesToExistingKnowledge` are **present and rendered as actionable links** in V1.1 (not
auto-applied — applying is V1.2). **Both providers return values that pass `DistillResultSchema`**; the
fallback may return empty arrays but never a divergent shape.

### AD-12 — Conversation title generation owner

**Binds:** `lib/storage/conversations.ts` and the chat flow. **Prevents:** an ad-hoc AI call or
out-of-repo title write.
**Rule:** Title is set by the conversation repo: **deterministic first-user-message-derived on create**
(offline-safe); an optional AI upgrade, when a key is set, goes through the same repo `update` path
(no direct DB write elsewhere). User rename uses the repo `update`.

## Consistency Conventions

- **Naming/structure mirror existing slices.** Route dirs `app/api/conversations`,
  `app/api/conversations/[id]`, `app/api/conversations/[id]/messages`, `app/api/distill`,
  `app/api/insights`, `app/api/insights/[id]`. Pages `app/discuss`, `app/insights`,
  `app/insights/[id]`. (Chat send + distill are POST endpoints under conversations.)
- **DTO/AI types** live in `lib/types.ts` (`ConversationInput`, `InsightInput`, `MessageInput`) and
  `lib/ai/provider.ts` (`KnowledgeDistillationResult`, `InsightDraft`, etc. + `DistillResultSchema`
  Zod). The provider gains `distillConversation(conversation, existingContext)` as the 7th method;
  both `AnthropicProvider` and `FallbackProvider` implement it.
- **Offline contract:** only chat _sending_ is key-gated (AD-5); history, distillation, Insights, and
  all existing features remain fully usable with no key.
- **Tests** follow existing Vitest patterns (repo round-trips, fallback determinism, route 400-guards,
  the buy/sell-absence assertion); `tsc` stays at 0 errors, `npm run build` clean.

## Stack (seed — unchanged from the existing app)

Next.js 15.1 (App Router, React 19, TS) · Prisma 6.3 / SQLite · Zod 3.24 · `@anthropic-ai/sdk` 0.40
(`claude-opus-4-8`) · Vitest 2.1. Versions verified against `package.json`. **One net-new runtime
dependency:** a Markdown renderer for assistant/user messages (FR-5) — the app has no renderer today
(existing surfaces use `white-space: pre-wrap`), so a small, well-maintained library (e.g.
`react-markdown`) is added in the chat-UI story. No other new deps; chat is request/response.

## Structural Seed (new/changed files — true at cold-start, owned by code thereafter)

```
prisma/schema.prisma              + Conversation, ConversationMessage, InvestmentInsight
lib/types.ts                      + ConversationInput, MessageInput, InsightInput (Zod)
lib/storage/conversations.ts      + create/get/list/update/delete + appendMessage/listMessages
lib/storage/insights.ts           + create/get/list/update/delete (+ filters)
lib/ai/provider.ts                + distillConversation, KnowledgeDistillationResult, DistillResultSchema
lib/ai/fallback.ts                + rule-based distillConversation
lib/ai/anthropic.ts               + distillConversation (claude path, fallback-on-error) + chat reply
lib/prompts/distill.ts            + buildDistillPrompt; chat system prompt reuses system.ts tone
lib/search/index.ts               ~ extend: findRelatedInsights(seed) for dedup context (AD-10)
app/api/conversations/...         + list/create, [id] get/patch/delete, [id]/messages POST (chat)
app/api/distill/route.ts          + POST conversationId -> KnowledgeDistillationResult
app/api/insights/...              + list/create, [id] get/patch/delete
app/discuss/page.tsx              + chat UI (thread list + composer + distill panel)
app/insights/page.tsx, [id]       + list + detail
app/page.tsx, lib/dashboard.ts    ~ Discuss primary CTA + Latest Insights section
app/components/Nav.tsx            ~ + Discuss, Insights links
app/actions/new/page.tsx          ~ read prefill + conversationId query params (AD-7 Action candidate)
app/reviews/[actionId]/page.tsx   ~ read prefill query params (AD-7 Review candidate, when targeted)
package.json                      ~ + react-markdown (assistant/user message rendering, FR-5)
```

## Capability → Architecture Map

| PRD area               | Component(s)                                                                      | Governing rule          |
| ---------------------- | --------------------------------------------------------------------------------- | ----------------------- |
| FR-1–8 Discuss chat    | `app/discuss`, `app/api/conversations*`, `conversations.ts`, anthropic chat reply | AD-5, AD-9, AD-A/B/D    |
| FR-9–15 Distillation   | `app/api/distill`, `distillConversation` (+fallback), distill UI, `distill.ts`    | AD-6, AD-7, AD-10, AD-B |
| FR-16–19 Insight       | `insights.ts`, `app/insights*`, `lib/types`                                       | AD-9, AD-8, AD-C/D      |
| FR-20–22 Dashboard/Nav | `lib/dashboard.ts`, `app/page.tsx`, `Nav.tsx`                                     | AD-A                    |
| NFR-2/AD-E safety      | `lib/prompts/system.ts` + distill prompt + tests                                  | AD-E                    |

## Deferred (not decided here)

InvestmentPrinciple entity & `/principles` · applying `updatesToExistingKnowledge` mutations ·
cross-object search over conversations/insights with status/source/confidence filters · streaming
chat · vector/RAG retrieval backend (interface kept ready, AD-10) · any new infra (operational
envelope unchanged: local dev, single SQLite file, single user). These are V1.2/V1.3 per the PRD.
