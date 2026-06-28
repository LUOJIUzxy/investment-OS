---
title: "Adversarial Architecture Review — Investment OS V1.1"
type: adversarial-review
spine: ARCHITECTURE-SPINE.md
created: 2026-06-28
reviewer: adversarial-agent (read-only)
---

# Adversarial Architecture Review — Investment OS V1.1

## Method

For each area under pressure, I construct **two concrete V1.1 implementation units** that each obey every stated AD to the letter yet still collide with each other. Each pair exposes a hole in the spine. Findings are ordered by severity: **CRITICAL** (write-path corruption or silent data loss) → **HIGH** (runtime contract mismatch that will surface as a bug) → **MEDIUM** (ambiguous hand-off that produces divergent but plausibly-valid implementations) → **LOW** (naming/consistency drift that accumulates technical debt).

---

## CRITICAL — Write-path corruption or silent data loss

### C-1 · KnowledgeDistillationResult shape is unspecified — Anthropic and Fallback can return structurally incompatible objects

**Units in conflict:**

- **Unit A — `lib/ai/fallback.ts :: distillConversation`**: Builder reads AD-6, sees "returns a Zod-validated `KnowledgeDistillationResult` of candidate drafts." The fallback must be deterministic. Builder models `KnowledgeDistillationResult` as flat for simplicity:

  ```ts
  {
    candidates: Array<{
      type: string;
      title: string;
      content: string;
      conversationId: string;
    }>;
  }
  ```

  All fields the fallback can derive without AI. Passes `DistillResultSchema.parse()` because the builder wrote that schema.

- **Unit B — `lib/ai/anthropic.ts :: distillConversation`**: Builder reads AD-6 and sees the PRD candidate types (InvestmentInsight with `source`, `status`, `confidence`; InvestmentSkill with `market`, `strategyType`; etc.). Builder models it as discriminated union:
  ```ts
  {
    summary: string;
    candidates: Array<
      | { type: "insight"; title: string; content: string; source: string; status: string; confidence?: number; tags?: string[] }
      | { type: "skill"; title: string; content: string; market: string; strategyType: string }
      | { type: "action"; title: string; content: string; prefillFields: Partial<ActionInputT> }
      | ...
    >;
    suggestedLinks: Array<{ targetId: string; targetType: string }>;
    updatesToExistingKnowledge: Array<{ targetId: string; mutation: string }>;
  }
  ```

**How both obey the ADs:** AD-6 says "Zod-validated `KnowledgeDistillationResult`" but neither pins the schema. AD-9 lists the struct seed file (`lib/ai/provider.ts`) but does not enumerate its fields. Each builder writes their own `DistillResultSchema`.

**Collision:** The distill-review UI receives Unit B's shape (discriminated union with `type`-specific fields), but when Anthropic errors and falls through to Unit A's fallback, the `type: "insight"` object is missing `source`, `status`, and `confidence`. The UI reads `candidate.source` → `undefined`. The accept handler calls `InsightInput.safeParse(candidate)` → validation fails on the required `source` field → candidate is inline-blocked. Every fallback-produced candidate is permanently unacceptable without a key. This violates NFR-1 (offline integrity: distillation must work offline).

**Additionally:** `suggestedLinks` and `updatesToExistingKnowledge` appear in Unit B but not Unit A. UI code that accesses `.suggestedLinks?.map(...)` will silently produce an empty render from fallback output, whereas the offline-key scenario should still render something.

**Gap:** The spine names the type and its Zod schema but does not enumerate a single field. No shared type stub exists in the codebase yet.

**Proposed tightening AD:**

> **AD-6a — `DistillResultSchema` is the contract, spelled out in the spine.**
> The spine must enumerate the full Zod schema literal — at minimum:
>
> ```
> { summary: string; candidates: CandidateDraftSchema[]; suggestedLinks: SuggestedLinkSchema[]; updatesToExistingKnowledge: UpdateSuggestionSchema[] }
> CandidateDraftSchema = { type: InsightDraftSchema | SkillDraftSchema | JournalDraftSchema | MistakePatternDraftSchema | ActionDraftSchema | ReviewDraftSchema }
> InsightDraftSchema = { title: z.string(), content: z.string(), source: z.literal("CONVERSATION"), status: z.enum(INSIGHT_STATUSES), confidence: z.number().int().min(1).max(5).optional(), tags: z.array(z.string()).default([]) }
> ActionDraftSchema = { title: z.string(), content: z.string(), prefillFields: Partial<ActionInputSchema> }
> ```
>
> The fallback MUST produce objects whose per-type fields satisfy the same per-type sub-schema. Missing fields default to spine-specified values (`source: "CONVERSATION"`, `status: "DRAFT"`, `confidence: undefined`, arrays: `[]`). Two files import the schema from `lib/ai/provider.ts`; neither writes their own.

---

### C-2 · Backlink write: two owners of `relatedConversationIds` with no write-time protocol

**Units in conflict:**

- **Unit A — distill-review UI accept handler for Insight**: Builder reads AD-8 ("the knowledge object owns the back-reference; a provenance `conversationId` on objects distilled from chat"). Interprets this as: on accept, call `lib/storage/insights.ts :: createInsight({ ..., conversationId: conversationId, relatedConversationIds: [conversationId] })`. The repository writes both.

- **Unit B — `app/api/conversations/[id]/messages` POST (chat send)**: Builder reads AD-8 and FR-8 ("each new user/assistant message is persisted as it is created"). Separately, builder reads FR-13 ("accepted candidates are linked back to the source conversation"). Builder interprets "linking" as the conversation-messages route appending the new insightId to the conversation's side. Builds `Conversation.linkedInsightIds` as a JSON column on `Conversation` (not on `Insight`), writing it from the messages route after the accept webhook or from the distill endpoint.

**How both obey the ADs:** AD-8 says the knowledge object owns the backref. It does NOT say the Conversation model cannot have a forward ref. Unit B's builder reads AD-8 as constraining delete-cascade behavior, not as forbidding a `linkedInsightIds` column on `Conversation`. AD-9 lists `InvestmentInsight.relatedConversationIds` but does not explicitly say `Conversation` has no relation columns.

**Collision:** Two JSON-string columns now track the same relationship, written from different code paths, with no synchronization. Delete the Insight: `Conversation.linkedInsightIds` is stale but orphan-tolerant per AD-8. Re-distill: the dedup context (`findRelatedInsights`) reads `relatedConversationIds` from Insights; the dashboard "Latest Insights" reads from `Conversation.linkedInsightIds`. They diverge after any out-of-order operation.

**Additionally:** `createdInsight.conversationId` (provenance) vs `relatedConversationIds` (array) — the spine uses both terms. If `conversationId` is a scalar column and `relatedConversationIds` is the JSON array, are they always in sync? The spine does not say `conversationId` is a Prisma column — a builder may implement it as a derived/computed field, another as a real column.

**Proposed tightening AD:**

> **AD-8a — `Conversation` schema has zero relation columns; `InvestmentInsight` has exactly two provenance fields.**
> Add to the spine: `Conversation` model contains no `linkedInsightIds`, `linkedSkillIds`, or similar forward-ref columns — not now, not as "forward-compat reserved" stubs. `InvestmentInsight` has a scalar nullable `conversationId String?` (the primary-source conversation, written once on creation) and a JSON-string `relatedConversationIds String @default("[]")` (additional conversation links, written by the insight repo only). No other module writes to `relatedConversationIds`. The messages route never writes to Insight columns.

---

## HIGH — Runtime contract mismatch / definite bug at integration time

### H-1 · AD-5 "needs key" response shape unspecified — chat API and /discuss UI will disagree on what HTTP 503 means

**Units in conflict:**

- **Unit A — `app/api/conversations/[id]/messages/route.ts` POST**: Builder reads AD-5 ("returns a typed 'needs key' response (HTTP 503)"). Implements:

  ```ts
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json(
      { error: "ANTHROPIC_API_KEY not set" },
      { status: 503 },
    );
  }
  ```

  A plain `{ error: string }` shape at 503.

- **Unit B — `app/discuss/page.tsx` chat composer**: Builder reads AD-5 ("the UI disables sending with a notice"). Implements a proactive key-check: on mount, calls the chat endpoint with a test payload OR reads a separate `/api/status` endpoint. The component code that handles the 503 response from a real send looks for `response.keyRequired === true` to differentiate "no key" from other 503s (e.g., Anthropic outage).

**How both obey the ADs:** AD-5 says "typed 'needs key' response (HTTP 503)" but does not specify the body shape. Unit A's `{ error: string }` is typed. Unit B's `{ keyRequired: boolean }` check is also typed. Both builders read "typed" as meaning "has a JSON body."

**Collision:** UI checks `data.keyRequired` → `undefined` (falsy) → treats 503 as a generic server error, shows "Something went wrong" instead of the "needs key" notice. The user cannot distinguish a missing key from Anthropic being down. The "disables sending with a notice" behavior from AD-5 is broken.

**Additionally:** AD-5 says the UI "disables sending with a notice" on page load, not only on a failed send. But the response shape is only defined for the send endpoint. If the UI does a preflight check to detect key absence, that requires either a dedicated `/api/status/key` endpoint (not in the spine's file list) or calling the send endpoint, which wastes the user's message.

**Proposed tightening AD:**

> **AD-5a — Chat gating response contract and preflight mechanism are pinned.**
> The chat endpoint returns `{ ok: false; reason: "NO_API_KEY" }` at HTTP 503 specifically for a missing key (distinguished from `{ ok: false; reason: "UPSTREAM_ERROR" }` at 503 for other failures). The `/discuss` UI detects key absence via a `GET /api/conversations` or a dedicated `GET /api/distill/status` returning `{ chatEnabled: boolean }` — not via a failed send. The spine names the exact field: `reason: "NO_API_KEY"`.

---

### H-2 · AD-7 candidate→strict-entity hand-off: query-param vs. draft-store, and the target form does not currently accept `conversationId`

**Units in conflict:**

- **Unit A — distill-review UI accept handler for `ActionDraft`**: Builder reads AD-7 ("navigates to the existing Record/Review form pre-filled, carrying the `conversationId`"). Implements:

  ```ts
  router.push(
    `/actions/new?prefill=${encodeURIComponent(JSON.stringify(candidate.prefillFields))}&conversationId=${conversationId}`,
  );
  ```

  Uses URL query params. Large prefill objects (asset name + market + actionType + thesis) can exceed URL length limits or break SSR parsing.

- **Unit B — `/app/actions/new/page.tsx`** (existing form): Builder reads AD-7 and adds prefill support. Reads `searchParams.prefill` from the URL and `JSON.parse`s it. But `searchParams` is only available in server components; the existing `app/actions/new/page.tsx` is a client component (verified: it uses `useState` throughout). So builder implements a Zustand/React context draft store instead:
  ```ts
  // lib/draft-store.ts
  const useDraftStore = create<{ draft: Partial<ActionInputT> | null; set: (d) => void }>(...)
  // distill-review sets it, actions/new reads it on mount
  ```

**How both obey the ADs:** AD-7 says "navigates to the existing Record/Review form pre-filled, carrying the `conversationId`" — it does not specify the mechanism. Both are valid navigation-with-state patterns.

**Collision:** Mechanism incompatibility is total: Unit A encodes in URL params, Unit B reads from a store. The form receives nothing. Additionally, the existing form (`app/actions/new/page.tsx`) currently has no `conversationId` prop, no prefill-reading code, and no `conversationId` state variable — the spine defers the mechanism to story-level but the form is already built. Whichever builder adds prefill support owns `app/actions/new/page.tsx`; whichever builder adds the distill-review handler owns `app/discuss`. Without a pinned protocol, both touch the same file independently and conflict at merge.

**Additionally:** For `InvestmentReview` candidates, AD-7 says "a target `actionId`" is required. The distill review-candidate hand-off to `/reviews/[actionId]` depends on the candidate having a known `actionId`. But a conversation about a trade rarely names an exact action by database ID. The candidate's `prefillFields.actionId` will be undefined. The existing review form at `/app/reviews/[actionId]/page.tsx` requires `actionId` as a path param — there is no `/reviews/new` form that accepts partial fields. The entire strict-entity routing for `Review` candidates leads to a dead end.

**Proposed tightening AD:**

> **AD-7a — Pre-fill mechanism is pinned to sessionStorage + a typed `DraftPrefill` key.**
> The distill-review UI writes a `DraftPrefill` JSON blob to `sessionStorage` under a fixed key (`investment-os:draft-prefill`) before `router.push()`. The target form reads and clears it on mount. This avoids URL length limits and works in client components. `conversationId` is a top-level field of `DraftPrefill` (not inside `prefillFields`). The spine must acknowledge that `app/actions/new/page.tsx` needs a prefill-reading code path and mark it as a required change in the structural seed. For Review candidates: if no `actionId` is resolvable from the conversation, the candidate is downgraded to a Journal/Insight candidate or discarded with a UI message — not silently navigated to a broken route.

---

### H-3 · AD-10 capped window: the "config constant" has no defined home, causing two builders to define it independently

**Units in conflict:**

- **Unit A — `lib/ai/anthropic.ts :: distillConversation`**: Builder reads AD-10 ("capped most-recent-message window (config constant)"). Defines at the top of `anthropic.ts`:

  ```ts
  const DISTILL_MESSAGE_WINDOW = 40;
  ```

- **Unit B — `app/api/distill/route.ts`**: Builder reads AD-10 and also needs to surface truncation to the user. Wants to know the cap to compute "N messages were excluded." Defines:
  ```ts
  const DISTILL_MESSAGE_WINDOW = 30; // conservative for token budget
  ```
  and passes only the last 30 messages to `distillConversation()`.

**How both obey the ADs:** AD-10 says "config constant" but does not name the module that owns it or its value. "Config" could mean a constant in the caller or in the callee.

**Collision:** The route slices to 30 messages before calling the provider; the provider then internally re-slices to 40. The effective window is 30 (the route's slice wins because the provider receives only 30 messages). But the truncation-notification logic in the route compares `messages.length > 30`, while the provider compares the full thread length against 40. If the thread has 35 messages, the route says "truncated, showing last 30" but the provider sees 30 messages and reports no truncation — two conflicting signals to the user.

**Additionally:** The fallback provider must also implement the same window logic. A third builder writes `lib/ai/fallback.ts :: distillConversation` and imports... what? There is no exported constant.

**Proposed tightening AD:**

> **AD-10a — The window constant is exported from `lib/ai/provider.ts`.**
> Add to the spine: `export const DISTILL_MESSAGE_WINDOW = 40;` lives in `lib/ai/provider.ts` alongside `DistillResultSchema`. The distill API route imports this constant to compute the slice and the truncation notice. Both `AnthropicProvider.distillConversation` and `FallbackProvider.distillConversation` receive a pre-sliced array and do NOT re-slice internally. Truncation detection: `fullMessageCount > DISTILL_MESSAGE_WINDOW` computed once in the route, surfaced in the API response and in `KnowledgeDistillationResult.truncated: boolean`.

---

### H-4 · AD-9/AD-10 `findRelatedInsights` interface: search module extension is unspecified, causing the dedup context call to be incompatible with `lib/search`'s existing `SearchSeed` shape

**Units in conflict:**

- **Unit A — `lib/ai/anthropic.ts :: distillConversation`**: Builder reads AD-10 ("fetched through a stable retrieval interface (reuse/extend `lib/search`)"). Calls:

  ```ts
  import { findRelatedInsights } from "@/lib/search";
  const existingInsights = await findRelatedInsights({
    q: conversationSummary,
  });
  ```

  Expects `findRelatedInsights` to exist in `lib/search/index.ts`.

- **Unit B — `lib/search/index.ts`**: Builder tasked with "extend: findRelatedInsights(seed) for dedup context (AD-10)" reads the existing `SearchSeed` interface (`{ q?, market?, strategyType? }`) and the existing `ScoredAction[]` / `ScoredSkill[]` return types. Builder writes:
  ```ts
  export async function findRelatedInsights(
    seed: SearchSeed,
  ): Promise<{ insight: InvestmentInsight; score: number }[]>;
  ```
  But `InvestmentInsight` is a Prisma model type not yet imported into `lib/search/index.ts`. Builder imports it from `@prisma/client`. Return type is a raw Prisma row.

**How both obey the ADs:** AD-10 says "stable retrieval interface (reuse/extend `lib/search`), keyword-based now, vector-swappable later." Both builders extend `lib/search`. The interface name `findRelatedInsights` is named in the spine's structural seed.

**Collision:** Unit A passes `{ q: conversationSummary }` (a long multi-sentence summary, not a keyword). Unit B tokenizes it as a keyword search over Insight `title` and `content` columns — which may be fine. But the return type is a raw Prisma `InvestmentInsight` row, while Unit A's caller (`distillConversation`'s prompt builder) expects a simplified `{ id, title, content }` shape for the prompt context. If the function returns the full Prisma row (including all JSON-string id arrays as raw strings), the prompt builder either crashes on `relatedConversationIds` (string, not array) or silently embeds unformatted JSON into the distill prompt.

**Additionally:** The `SearchSeed` type lives in `lib/search/index.ts` and contains `q`, `market`, `strategyType`. Insights have neither `market` nor `strategyType` — the seed shape is action/skill-oriented. A builder may (correctly) extend `SearchSeed` with `InsightSearchSeed`; another builder reuses `SearchSeed` directly. Without a pin, `findRelatedInsights`'s parameter type is ambiguous.

**Proposed tightening AD:**

> **AD-10b — `findRelatedInsights` signature is pinned in the spine.**
> Add to the spine: `findRelatedInsights(seed: { q: string; limit?: number }): Promise<InsightContext[]>` where `InsightContext = { id: string; title: string; content: string; status: string }`. The function must NOT return raw Prisma rows. `lib/search/index.ts` exports this type alongside the existing `SearchSeed`. The prompt builder receives `InsightContext[]` and is not responsible for parsing JSON-string columns.

---

## MEDIUM — Ambiguous hand-off / divergent-but-plausible implementations

### M-1 · AD-9 message ordering: `createdAt` ordering with client-supplied timestamps enables reordering attacks

**Units in conflict:**

- **Unit A — `lib/storage/conversations.ts :: appendMessage`**: Builder reads AD-9 ("messages ordered by `createdAt`"). Interprets as: the Prisma model has `createdAt DateTime @default(now())`, so ordering is by DB-assigned `createdAt`. The `appendMessage` function ignores any client-supplied `createdAt`.

- **Unit B — `app/api/conversations/[id]/messages/route.ts`**: Builder reads AD-8's "each new user/assistant message is persisted as it is created" and AD-9's `createdAt` ordering. To display the user's message immediately while waiting for the AI response, the UI passes `{ role: "USER", content, createdAt: new Date().toISOString() }`. The route's `readJsonBody` + `MessageInput` Zod schema (yet to be written) includes `createdAt?: string`. The repo `appendMessage` writes the client-supplied timestamp.

**Collision:** Both approaches are consistent with AD-9 as written. But if Unit B's schema accepts `createdAt`, a crafted request can insert a message with `createdAt: "2020-01-01"`, which will sort before all other messages — a trivial reordering. More practically: clock skew between client and server means messages from two rapid sends arrive out of order.

**Proposed tightening AD:**

> **AD-9a — `ConversationMessage.createdAt` is always DB-assigned (`@default(now())`); `MessageInput` schema excludes `createdAt`. Message list order is always `ORDER BY createdAt ASC`.**

---

### M-2 · AD-6/AD-7 "same Zod schema as manual creation" — which module owns the re-validation, and which schema is "the same"?

**Units in conflict:**

- **Unit A — distill-review UI (`app/discuss/page.tsx`)**: Builder reads "on accept, the candidate is validated with the same Zod schema as manual creation." Runs `InsightInput.safeParse(candidate)` client-side in the accept handler. Blocks invalid candidates with an inline message. Never calls the server if invalid.

- **Unit B — `app/api/insights/route.ts` POST**: Builder reads AD-D ("mutating routes guard the body with `readJsonBody` (400 on malformed) and Zod-validate") and AD-6 ("re-validate with the same Zod schema as manual creation"). The route runs `InsightInput.safeParse(body.data)`. A candidate that fails client-side is never sent; a candidate that passes client-side may fail server-side if the schemas diverge (e.g., the route uses a slightly updated `InsightInput` that requires a new field, while the client still has a cached build using the old schema).

**Collision (subtle):** Not a collision in isolation, but if `InsightInput` is ever updated (e.g., `status` becomes required, or `confidence` minimum changes), the client-side candidate validation is stale until the next build. The fallback candidate shape from Unit A of C-1 (with missing `source`) will be caught by the server but not by the client — or vice versa. This is the double-validation pattern, which is fine, but neither path is authoritative. The spine says "re-validate" but implies both client and server do it.

**Proposed tightening AD:**

> **AD-6b — The server route is the authoritative validator; client-side validation is UX-only.** The accept flow is: client runs `safeParse` for UX feedback only; the route always re-validates with `InsightInput`; the route's 400 response is rendered as an inline error on the candidate. This is the same pattern as `app/api/actions/route.ts` POST (verified in codebase). Document it explicitly so story authors do not treat client-side validation as sufficient.

---

### M-3 · AD-8 backlink write timing: when exactly is `relatedConversationIds` written — at accept or at creation?

**Units in conflict:**

- **Unit A — distill-review accept handler**: Builder reads "accepted candidates are linked back to the source conversation (the saved object records the originating `conversationId`)." Writes `conversationId` at creation via `createInsight({ conversationId, relatedConversationIds: [conversationId] })`.

- **Unit B — `lib/storage/insights.ts :: createInsight`**: Builder sees `conversationId` as provenance and `relatedConversationIds` as the multi-value relation. Builder's `createInsight` signature takes `InsightInput` (which does not yet include `conversationId` or `relatedConversationIds` — both are derived). Builder writes `conversationId` to the scalar column but initializes `relatedConversationIds` to `"[]"`, expecting a separate `addRelatedConversation(insightId, conversationId)` call.

**Collision:** Unit A writes `relatedConversationIds: [conversationId]` at creation. Unit B initializes it to `[]`. After the `createInsight` call the field is `[]`. The separate add-call from Unit A never fires (Unit A expected create to do it). Result: `relatedConversationIds` is always empty for distilled Insights; the FR-13 "link back to source conversation" requirement is silently not met.

**Proposed tightening AD:**

> **AD-8b — `createInsight` accepts `conversationId?: string`; when provided, the repo atomically sets both the scalar `conversationId` column AND initializes `relatedConversationIds` to `[conversationId]`.** No separate add-call is needed for the creation case. Subsequent updates use `updateInsight` to append to `relatedConversationIds`. The `InsightInput` Zod schema includes `conversationId: z.string().optional()` — it is part of the creation contract, not a separate write.

---

## LOW — Naming drift / consistency debt

### L-1 · `KnowledgeDistillationResult` vs `DistillResultSchema` — two names for one thing, no guidance on import

AD-6 names `KnowledgeDistillationResult` (the TypeScript type) and `DistillResultSchema` (the Zod schema). The spine also mentions `InsightDraft`, `SkillDraft` etc. as sub-types. But `SkillDraft`/`SkillDraftT` already exist in `lib/types.ts` (the existing app's Zod schema for skill creation). A builder implementing `SkillDraftSchema` inside `lib/ai/provider.ts` creates a parallel type that diverges from `SkillDraft` in `lib/types.ts` (the existing one lacks `conversationId` provenance). The spine does not reconcile these — two `SkillDraft` types with different shapes will coexist.

**Proposed tightening AD:**

> **AD-6c — Candidate draft types are named with a `Candidate` suffix to avoid collision with existing `*Draft` types.** `InsightCandidate`, `SkillCandidate`, `ActionCandidate` etc. live in `lib/ai/provider.ts`. Existing `SkillDraft`/`SkillDraftT` in `lib/types.ts` are unchanged. No file imports both a `*Draft` from `lib/types.ts` and a `*Draft` from `lib/ai/provider.ts`.

---

### L-2 · `conversationId` provenance field name inconsistency across entity types

AD-8 introduces `conversationId` as a scalar provenance field on distilled objects. But the existing entities (`InvestmentSkill`, `InvestmentJournal`, `MistakePattern`) have no such field — they will need it too once distillation targets them. The spine only mentions `InvestmentInsight`. A builder adding Journal candidates will invent their own provenance field name (`sourceConversationId`? `originConversationId`?).

**Proposed tightening AD:**

> **AD-8c — All distillation-targetable entities that persist provenance use the field name `conversationId String?` (nullable, scalar). This is mandated for all V1.1 content-shaped candidates: `InvestmentInsight`, `InvestmentJournal`, `InvestmentSkill`, `MistakePattern`. The Prisma column name is pinned. V1.2 additions follow the same convention.**

---

## Severity Summary

| Severity  | Count  | IDs                |
| --------- | ------ | ------------------ |
| CRITICAL  | 2      | C-1, C-2           |
| HIGH      | 4      | H-1, H-2, H-3, H-4 |
| MEDIUM    | 3      | M-1, M-2, M-3      |
| LOW       | 2      | L-1, L-2           |
| **Total** | **11** |                    |

---

## Proposed New / Tightened ADs (punch list)

| New AD | Closes | One-liner                                                                                |
| ------ | ------ | ---------------------------------------------------------------------------------------- |
| AD-6a  | C-1    | Pin every field of `DistillResultSchema` in the spine                                    |
| AD-8a  | C-2    | `Conversation` has zero forward-ref columns; two provenance fields on Insight only       |
| AD-5a  | H-1    | Pin `reason: "NO_API_KEY"` response field; specify preflight mechanism                   |
| AD-7a  | H-2    | sessionStorage `DraftPrefill` hand-off; Review-candidate dead-end resolution             |
| AD-10a | H-3    | `DISTILL_MESSAGE_WINDOW` exported from `provider.ts`; route owns slicing, not provider   |
| AD-10b | H-4    | `findRelatedInsights(seed: {q,limit?}): InsightContext[]` pinned in spine                |
| AD-9a  | M-1    | `createdAt` always DB-assigned; `MessageInput` excludes it                               |
| AD-6b  | M-2    | Server route is authoritative validator; client-side is UX-only                          |
| AD-8b  | M-3    | `createInsight` atomically sets scalar `conversationId` + array `relatedConversationIds` |
| AD-6c  | L-1    | Candidate draft types use `*Candidate` suffix to avoid existing `*Draft` collisions      |
| AD-8c  | L-2    | All distillation-targetable entities use `conversationId String?` for provenance         |
