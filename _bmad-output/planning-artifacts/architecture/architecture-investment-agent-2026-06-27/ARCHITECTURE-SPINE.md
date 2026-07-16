---
title: "Architecture Spine — Investment OS V1.1–V1.2 (Discuss, Knowledge System & Graph)"
status: final
created: 2026-06-28
updated: 2026-07-08
altitude: feature
scope: "V1.1 conversation-first slice (Conversation/Message/Insight + chat + distillation) extended with the V1.2 knowledge system: coach memory loop, InvestmentPrinciple, confidence scoring, and the KnowledgeLink graph"
---

# Architecture Spine — Investment OS V1.1–V1.2 (Discuss, Knowledge System & Graph)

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

## Invariants & Rules (new to V1.2 — knowledge system & graph)

Phases: 1 (memory loop + confidence), 1.5 (InvestmentPrinciple), 2 (KnowledgeLink). `InvestmentPrinciple`, `InvestmentSkill`, and `MistakePattern` are **instances of AD-9** (same Prisma + `lib/storage` + `lib/types` Zod + JSON-string relation-array pattern); `AD-9`'s "`relatedPrincipleIds` reserved/empty until V1.2" is now **live**.

### AD-13 — Two confidence scales, named distinctly

**Binds:** every knowledge entity, `KnowledgeLink`, and the distillation drafts. **Prevents:** a 0–100 value being read as the legacy 1–5 scale (or vice-versa).
**Rule:** The token **`confidence` always means the legacy 1–5 scale** (`InvestmentAction`, and the pre-existing `confidence` columns on Insight/Skill). The **V1.2 knowledge confidence is a separate field `confidenceScore`, always 0–100**, on `InvestmentInsight`, `InvestmentPrinciple`, `InvestmentSkill`, `MistakePattern`, and `KnowledgeLink`. Never name a 0–100 value `confidence`; never widen `confidence` to 0–100. Both may coexist on one row.

### AD-14 — Coach chat prompt is separate from the JSON-extraction tone

**Binds:** `lib/ai/chat.ts`, `lib/prompts/discuss.ts`, `lib/prompts/system.ts`. **Prevents:** free-form chat inheriting the "respond in strict JSON" constraint, and the extraction prompts drifting conversational.
**Rule:** `/discuss` free-form chat builds its system prompt from **`buildDiscussSystemPrompt(memory)`** (prose; abstraction layers; **one** sharp core question, not a checklist; the AD-E no-buy/sell/no-price rules carried verbatim). **`SYSTEM_TONE` (strict-JSON) is reserved for the structured extraction prompts** (record/review/skill/decision/journal/distill) and must not be reused for chat. AD-B's fallback rule still holds for the _structured_ methods; chat stays key-gated per AD-5.

### AD-15 — Memory loop: keyword retrieval behind a stable interface, retrieve only what is rendered

**Binds:** `retrieveRelevantMemory`, `RelevantMemoryContext`, `buildDiscussSystemPrompt`. **Prevents:** wasted retrieval work (querying memory types nobody renders) and a hard-wired retrieval backend.
**Rule:** Before a `/discuss` reply, **`retrieveRelevantMemory({ latestUserMessage, … })`** returns a `RelevantMemoryContext` containing **exactly the memory types the prompt renders** — currently insights, skills, mistake patterns, principles (principles rendered first). It is **keyword-based now, RAG-swappable behind the same interface** (mirrors AD-10's `findRelatedInsights`). Adding a retrieved type and rendering it move together; never retrieve a type the prompt drops.

### AD-16 — KnowledgeLink is one generic, allow-list-validated, app-integrity edge table

**Binds:** the `KnowledgeLink` model, `lib/storage/knowledgeLinks.ts`, **every** node delete path, and every link writer (distillation, backfill, future callers). **Prevents:** per-pair table sprawl, illegal/nonsense edges, dangling edges with no FK to catch them, and divergent write paths that bypass validation.
**Rule:**
(a) **All cross-entity edges live in one polymorphic `KnowledgeLink` table** (`sourceType/Id → relationType → targetType/Id`, `reason?`, `confidenceScore?`). Adding a node type (`KNOWLEDGE_OBJECT_TYPES`) or relation type (`KNOWLEDGE_RELATION_TYPES`) is an **enum-const edit, never a schema change**.
(b) **All writes go through `createLink`**, which enforces the **`LEGAL_EDGES` allow-list** (`RELATED_TO` is the allow-list-exempt catch-all) and **rejects self-links** — never `prisma.knowledgeLink.create` directly. Edges are stored **active-voice** (`source <VERB> target`).
(c) **No DB foreign key** (polymorphic), so integrity is app-level: **every node delete path MUST call `deleteLinksFor(type, id)`** (both directions); readers (`getRelatedKnowledge`) **tolerate dangling endpoints** by falling back to an id slice — there is no write-time existence check (symmetric tolerance).
(d) **Edge metadata (`reason`/`confidenceScore`) is immutable after first write** — `createLink` is idempotent on the unique key and returns the existing row unchanged; revising edges is Phase 3.

### AD-17 — Relationship migration is staged, not big-bang

**Binds:** the AD-9 `related*Ids` JSON-string arrays, every relationship write site, and every relationship reader. **Prevents:** a single ~19-file atomic cutover, one page displaying a relationship twice, AND a graph that goes stale between backfills because a new array write never became an edge.
**Rule (amended):**

1. **All new relationship writes MUST create `KnowledgeLink` edges at write time** — every site that writes a `related*Ids` array **dual-writes** the corresponding edge(s) via `createLink`, using a **single shared field→edge mapping** reused by the one-time backfill so backfilled and freshly-written edges are indistinguishable. The mapping uses the **canonical `LEGAL_EDGES` triple where one exists**, else `RELATED_TO`: `relatedConversationIds → CONVERSATION PRODUCED INSIGHT` (provenance; conversation is the source), `relatedPrincipleIds → INSIGHT SUPPORTS PRINCIPLE`, `Principle.relatedInsightIds → INSIGHT SUPPORTS PRINCIPLE`, `Principle.relatedSkillIds → SKILL IMPLEMENTS PRINCIPLE`; all other insight arrays → `INSIGHT RELATED_TO <target>`.
2. **Legacy `related*Ids` arrays may be written only for backward compatibility and are deprecated** — kept in sync as a dual-write for existing array readers until the incremental Phase 2.5 cutover drops the columns; no new reader may depend on them.
3. **Readers MUST use `KnowledgeLink` as the authoritative source** — a page that renders `KnowledgeLink` for a node hides that node's legacy array rendering (no double-display; the insight detail page is the first such page).
   The one-time `db:backfill-links` script remains, but is now only for pre-existing rows / re-sync — it is not the mechanism that keeps the graph current (dual-write is).

### AD-18 — Update proposals are ephemeral drafts, applied in place, provenance via edges (Phase 3)

**Binds:** the `updatesToExistingKnowledge` contract, the apply path, the target entity repos. **Prevents:** a persisted proposal/status machine, a second under-validated mutation path, silent auto-apply, and lossy edits with no trace.
**Rule:** `updatesToExistingKnowledge` are **transient drafts** (AD-6/AD-11 — not persisted, not auto-applied; **no `KnowledgeUpdateProposal` table, no status FSM, no review-later queue**). On explicit user accept, the update is applied through that entity's repo, **re-validated with the entity's input Zod** (AD-6/AD-7). `updateType`: `APPEND`, `REVISE`, `CONFIRM` (advance status toward `CONFIRMED` and/or raise `confidenceScore`), `DEPRECATE` (mark deprecated — see AD-20). **MERGE is not a distinct updateType** — deduping a near-duplicate new candidate into an existing object is realized as an `APPEND` proposal that replaces the would-be new candidate; two-existing-node merge is deferred. Applies to content-shaped targets (Insight, Principle) for APPEND/REVISE; CONFIRM/DEPRECATE apply to all four knowledge types. `UpdateSuggestion` carries `confidenceScore` (0–100, AD-13); the provider decides create-vs-update (Anthropic primary; `FallbackProvider` deterministic — a near-duplicate proposes `APPEND` instead of a new object).
**Amended by AD-23 (Phase 6):** apply is **no longer in-place-destructive for content**. `APPEND` (`content = old + proposedChange`) and `REVISE` (`content = proposedChange`) each create a **new version** via `revise*` (non-destructive; supersedes the original "REVISE destructive, no version history until Phase 4" wording). `CONFIRM`/`DEPRECATE` remain **in-place** lifecycle marks on the current version via `update*Meta`. No content-mutation path remains anywhere (manual UI edits also route through `revise*`).

### AD-19 — Search-before-propose reuses the AD-10 retrieval interface across knowledge types (Phase 3)

**Binds:** `distillConversation`, `DistillContext`, `lib/search`, the distill route. **Prevents:** distillation inventing a parallel similarity mechanism, or proposing updates against a partial view of existing knowledge.
**Rule:** Before emitting candidates, distillation searches existing knowledge through the **stable AD-10 `findRelated*` interface**, extended to Insight + Principle (keyword now, RAG-swappable per AD-15). `DistillContext` carries the related-* arrays (`relatedInsights` live; `relatedPrinciples` added; skill/pattern arrays already stubbed). The provider reasons over that context to choose create-new vs propose-update.

### AD-20 — Deprecation marks, never deletes; apply adds only provenance edges (Phase 3)

**Binds:** the apply path, `createLink`, `KNOWLEDGE_RELATION_TYPES`/`LEGAL_EDGES`, the deprecation fields. **Prevents:** a DEPRECATE destroying a node or orphaning its edges; the update flow leaking edge-mutation semantics.
**Rule:** `DEPRECATE` **never deletes** the target — it marks it: Insight/Principle set `status = "DEPRECATED"` (existing enum) **plus** `deprecatedAt`/`deprecatedReason`; Skill/MistakePattern (no status enum) use `deprecatedAt`/`deprecatedReason` (present ⇒ deprecated). Existing edges **remain**; deprecated nodes are deemphasized on read, not hidden. Applying any update **only ADDS** a KnowledgeLink edge via `createLink` (AD-16) whose relation is derived from `updateType` — `APPEND`/`REVISE` → `UPDATES`, `CONFIRM` → `CONFIRMS`, `DEPRECATE` → `DEPRECATES` (new relation-enum value) — with **source = the distilled `CONVERSATION`**, target = the mutated node. New `LEGAL_EDGES` triples (`CONVERSATION {UPDATES|CONFIRMS|DEPRECATES} {INSIGHT|PRINCIPLE|SKILL|MISTAKE_PATTERN}`). **No edge is deleted, rewritten, or re-pointed** — AD-16(d) stays intact; true edge revision + prune-on-update remain Phase 4.

### AD-21 — Graph-augmented memory retrieval (Phase 4)

**Binds:** `retrieveRelevantMemory`, the distill route's `DistillContext` construction, `KnowledgeLink` traversal, `lib/search`. **Prevents:** a retrieval rewrite that breaks the AD-10/AD-15 interface; the coach recalling retired knowledge; unbounded/cyclic traversal; and reaching for a vector store when the graph already exists.
**Rule:** Memory retrieval is **graph-augmented over the existing `KnowledgeLink` edges — no vectors, no embeddings, no new infrastructure.** One shared traversal core serves BOTH coaching (`retrieveRelevantMemory` → `RelevantMemoryContext`) and distillation (the distill route → `DistillContext` fields `relatedInsights`/`relatedPrinciples`/`relatedSkills`/`relatedPatterns`). The pipeline: (1) **SEED** with the existing keyword/text search (`findRelated*`, AD-10/AD-15 interface unchanged); (2) **EXPAND** by BFS over `KnowledgeLink` (both directions via `getLinksFor`), `maxDepth` small (default **2**), a **visited set** for cycle-safety, and a total-node cap, collecting only the four **knowledge** node types (Insight/Principle/Skill/MistakePattern) even when traversing through experience edges; (3) **RANK** by graph distance (closer first), edge-type weight (`EDGE_WEIGHTS`: semantic edges like SUPPORTS/IMPLEMENTS above RELATED_TO), node `confidenceScore`, and recency — with keyword seeds ranked above expanded nodes, and target-type priority expressed structurally by the per-type arrays; (4) **EXCLUDE deprecated** nodes (Insight/Principle `status="DEPRECATED"`; Skill/MistakePattern `deprecatedAt != null`) at both seed and expansion. The `retrieveRelevantMemory` signature and `RelevantMemoryContext` shape are **unchanged** (AD-15); keyword-only is the fallback when the graph is empty; vector/RAG remains a future swap behind this same interface. **Out of scope (unchanged by Phase 4):** edge deletion/rewrite/re-point (AD-16(d) intact), transactional apply, two-existing-node MERGE, Phase 3 apply semantics.
**Amended by AD-23 (Phase 6):** the step-4 exclusion now drops **deprecated OR superseded** nodes — retrievable predicate := `(not deprecated) AND (is current version)` — applied at the same seed + expand points, and mirrored in entity lists, dashboard, search, and the `DistillContext`/search-before-propose readers. (Entity versioning / REVISE history is now IN scope as of Phase 6.)
**Amended by AD-24 (Phase 7):** the keyword-only SEED is replaced by a **hybrid SEED** (vector-topK ∪ keyword-candidates); the rest of the pipeline (BFS expand, rank, exclude) is unchanged. Vector/RAG is now IN scope as AD-24; the non-goal statement is superseded.

### AD-22 — KnowledgeLink is the sole store for knowledge-layer relationships (Phase 2.5)

**Binds:** the knowledge entity repos (`insights`/`principles`/`skills`), their create/update inputs, the create routes, `prisma/schema.prisma`. **Prevents:** the two-source-of-truth dual-write debt (AD-17) persisting; a caller re-introducing a JSON-string relation array; entity creation silently owning relationship writes.
**Rule (fulfils AD-17's deferred cutover):** The knowledge-layer `related*Ids` JSON-string arrays are **retired** — dropped from `InvestmentInsight` (7), `InvestmentPrinciple` (2), and `InvestmentSkill` (`relatedCaseIds`), along with their serialization plumbing (`serializeRelations`, `insightLinkInputs`/`principleLinkInputs`, `backfillKnowledgeLinks`). **`KnowledgeLink` is now the ONLY store for knowledge-layer relationships.** Entity create/update handle **scalars only**; **relationships are created exclusively via `createLink`** (AD-16), by the caller/route after the entity exists — never as a side effect of entity creation (distill-accept creates the `CONVERSATION PRODUCED INSIGHT` provenance edge; skill creation creates the `SKILL RELATED_TO ACTION` case edges). **Exempt:** `DecisionCheck`'s `similarCaseIds`/`relevantSkillIds`/`matchedPatternIds` remain JSON-string columns — they are **point-in-time analysis output** of a decision-check, not curated knowledge relationships, and are read only by the decision-check surface.

### AD-23 — Entity versioning / evolution history: REVISE is non-destructive and uniform across knowledge types (Phase 6)

**Binds:** the three knowledge repos (`insights`/`principles`/`skills`), their create/revise/meta inputs, `applyKnowledgeUpdate`, `prisma/schema.prisma`, and every retrieval/list/dashboard/search/distill-context reader (amends AD-18, AD-21). **Prevents:** destructive content loss on revise; a per-type divergent versioning model (half-implemented); readers disagreeing on what "current" means; the coach recalling superseded versions; version bookkeeping leaking into the semantic graph.
**Rule:** REVISE is **non-destructive and identical across Insight / Principle / Skill.** **Model (implicit, chosen over an explicit `supersededById` marker):** `InvestmentInsight` and `InvestmentPrinciple` gain `version Int @default(1)` + a `previousVersionId` self-relation — the columns `InvestmentSkill` already has (Skill schema untouched; **no data backfill**). The **current version** is the row **with no successor** (no other row's `previousVersionId` points to it), queried **only** through one shared helper (`currentVersionFilter`/`listCurrent`) that **all readers of all three types use** — Skill's three existing reader sites (skills list, dashboard, detail "newer versions") are **retrofitted onto that same helper**, so consistency is real, not additive. **Operations (uniform per type, mirroring the existing `reviseSkill`/`updateSkillMeta` split):** `revise*(prevId, data)` creates a **new version** (any content change; non-destructive); `update*Meta(id, {confidenceScore, status?, deprecatedAt, deprecatedReason})` mutates the current version **in place** (lifecycle only). `applyKnowledgeUpdate`: `APPEND`/`REVISE` → `revise*`; `CONFIRM`/`DEPRECATE` → `update*Meta` (see the AD-18 amendment). **Lineage & edges:** version lineage is the **scalar `previousVersionId` FK, not a KnowledgeLink edge** — the graph stays semantic-relationships-only (the ego-graph shows no version chains). On revise, **all** KnowledgeLink edges incident to the prior version **carry forward** to the new version id via `createLink` (generalizing `reviseSkill`'s ACTION-only carry-forward to all edge types and all three entities); prior-version edges **remain** (immutable — AD-16(d); nothing deleted/re-pointed — AD-20). **Lifecycle states are distinct:** _superseded_ (replaced by a newer version; has a successor) vs _deprecated_ (current knowledge marked invalid, no replacement — AD-20); the detail-page history view distinguishes them ("v2 · superseded by v3" vs "deprecated — reason"). **Known trade-off:** edges accumulate across versions (readers only traverse current versions, so it's tolerable); edge prune deferred.

### AD-24 — Hybrid Vector + Graph Retrieval: vectors discover, graph explains (Phase 7)

**Binds:** `EmbeddingProvider` interface, `NodeEmbedding` table, embedding call-sites in knowledge-entity repos (Insight/Principle/Skill/Action), `db:embed` backfill script, the hybrid SEED step in `lib/memory.ts`, suggested-link proposal logic. **Prevents:** a vector-only retrieval path replacing the graph; auto-created edges bypassing `createLink`/`LEGAL_EDGES` (AD-16); a per-entity-column embedding design diverging from the one-table pattern; blocking knowledge writes on embedding failures; recalling superseded or deprecated nodes via vector search.
**Rule:** The **SEED** step of the AD-21 pipeline is replaced by a **hybrid seed**: `vectorTopK ∪ keyword-candidates`. The rest of the pipeline (BFS expand → rank → exclude) is unchanged; `retrieveRelevantMemory`'s signature and `RelevantMemoryContext` shape are **unchanged** (AD-15). Ranking gains a vector-similarity term alongside the existing distance/edgeWeight/confidenceScore/recency factors; keyword seeds and vector seeds both feed the same BFS expand.

**EmbeddingProvider:** A new interface mirroring `AIProvider`; `getEmbeddingProvider()` in `lib/ai/embeddings/index.ts` dispatches by environment — `TransformersEmbeddingProvider` (default, offline, no key) or `NullEmbeddingProvider` (graceful keyword-only fallback when the provider is absent or fails). Default implementation: **transformers.js + `all-MiniLM-L6-v2`** (384-dim, in-process via onnxruntime, offline, no API key required).

**Storage:** One polymorphic `NodeEmbedding` table (`nodeType TEXT, nodeId TEXT, vector BYTES, contentHash TEXT, model TEXT, dims INT, updatedAt DATETIME`), mirroring `KnowledgeLink`'s one-table philosophy. No DB FK — app-level lifecycle. Prisma stores the vector as `Bytes`; cosine similarity is computed **in JS** over the raw buffer (brute-force; no sqlite-vec extension loading). Only **current, non-deprecated** versions are embedded (AD-21 + AD-23 retrievable predicate).

**Generation:** **On-write best-effort** — the knowledge-entity repo calls the embedding provider on create/revise; a failure leaves the node un-embedded (keyword-only fallback for that node, no write blocked). A `db:embed` backfill script re-embeds all un-embedded or stale nodes (staleness = `contentHash` mismatch).

**Suggested links (on node create):** After embedding a new/revised node, compute cosine similarity against all current embedded nodes and surface pairs above a threshold as **link proposals only**. Proposals go through the existing `createLink` path (AD-16) if accepted — **no auto-edges, ever**. The suggestion surface is ephemeral (UI-only, not persisted as a proposal table).

**Non-goal (unchanged):** The graph stays the **source of truth** for relationships. Vectors serve semantic recall only; they do not replace graph edges, and there is no vector-only retrieval path. `KnowledgeLink` is still the sole relationship store (AD-16/22).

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

## Shipped since V1.1 (was deferred)

`InvestmentPrinciple` entity (V1.5 — AD-9 instance; `/principles` UI still deferred) · coach memory loop & `confidenceScore` (Phase 1, AD-13/14/15) · `KnowledgeLink` graph model + 1-hop display (Phase 2, AD-16/17).

## Deferred (not decided here)

- **Phase 2.5 cleanup (AD-17):** migrate the remaining `related*Ids` **readers** to `KnowledgeLink` subsystem-by-subsystem (writes already dual-write per the amendment), extend dual-write to the remaining write sites (skills `relatedCaseIds`, decision-check id arrays), then drop the deprecated array columns.
- **Phase 3:** applying `updatesToExistingKnowledge` mutations + `KnowledgeUpdateProposal`; `UPDATES`/`SUPERSEDES` edges; making edge metadata mutable (relaxing AD-16(d)); **edge removal / prune-on-update** (dual-write is additive today — a removed `related*Ids` id leaves its edge; `updateInsight` documents this).
- **Migration hygiene (any mapping change):** the field→edge mapping is versioned only by convention — changing it (as the AD-17 amendment did: conversation `RELATED_TO`→`PRODUCED`) leaves old-mapping edges with distinct unique keys. A one-time cleanup (clear `KnowledgeLink`, re-run `db:backfill-links`) is required; the backfill script documents this caveat.
- **Phase 4 (done):** multi-hop BFS traversal over `KnowledgeLink` and **graph-based** `retrieveRelevantMemory` (the RAG swap AD-10/AD-15 keep the interface ready for).
- **Phase 6 (AD-23) — entity versioning / evolution history is now DECIDED here, not deferred.** Still deferred: cross-version **edge prune** (edges accumulate across versions — AD-23 known trade-off); a two-version **content diff** view; version **rollback**; and an explicit `supersededById` marker (implicit "no successor" chosen instead).
- `/principles`, `/patterns/[id]`, and the shared detail-page graph panels shipped in the UI phase (all four knowledge types now). Still deferred: a full interactive whole-graph `/graph` page · cross-object search with status/source/confidence filters · streaming chat.
- **Operational envelope unchanged:** local dev, single SQLite file, single user — no new infra.
