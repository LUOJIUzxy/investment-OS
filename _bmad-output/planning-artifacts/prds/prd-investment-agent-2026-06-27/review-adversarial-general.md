# Adversarial Review — Investment OS V1.1 PRD ("Discuss with Agent")

**Verdict:** Solid vision, dangerously thin on implementation contracts — distillation schema, candidate-to-entity mapping, and the offline/online UX boundary each have gaps large enough to derail a dev story cycle without rework.

---

## CRITICAL

### C-1 — Action/Review candidate field mapping is undefined (FR-10, FR-13)

**What's wrong:** FR-10 lists `InvestmentAction` and `InvestmentReview` as candidate types, but the PRD never specifies how a distillation candidate maps to those entities' required fields. V1 Actions presumably require at minimum a ticker/asset, direction (buy/sell), quantity/price, and date; Reviews require a linked action. A conversation extract will almost never contain all of these — ticker may be implicit, quantity may be absent entirely.

**Why it bites:** The dev story for "save candidate as InvestmentAction" hits an immediate wall: does the distiller partially pre-fill the form and open an edit view? Does it create a skeletal record with nulls? Does it block save until required fields are filled? None of these is specified. The accept/edit/discard flow (FR-12) doesn't acknowledge that some types require a subsequent form interaction before the entity is valid. Without this, either (a) the builder invents a behavior that ships wrong, or (b) stories get blocked waiting for clarification.

**Fix:** For each candidate type, specify: which entity fields the distiller is expected to populate, which are optional vs. required-before-save, and what the UX is when required fields are missing (block accept? open partial form?). The simplest safe choice: Action/Review candidates open a pre-filled "new record" form rather than being accepted inline; say that explicitly.

---

### C-2 — InvestmentInsight candidate edit validation: no spec for "user edits into invalid state" (FR-12, FR-16)

**What's wrong:** FR-12 says users can "edit" each candidate before accepting. FR-16 defines the schema (`title`, `content`, `source`, `status`, `confidence 1–5`, `tags`, relation id arrays). The PRD says nothing about what happens when a user clears a required field (e.g. blanks the title or content) then clicks Accept, or sets confidence to 0 or 6.

**Why it bites:** The inline edit-in-place pattern (typical for this kind of review UI) makes validation especially tricky — do you validate on blur, on accept-click, or both? Does a Zod error on the candidate block the whole batch? Does it just block that one card? Is there an error state shown on the card? An inline form that silently saves invalid data corrupts the DB; one that blocks without explanation frustrates the user.

**Fix:** Add a one-paragraph spec: candidate edits are validated on accept-click against the same Zod schema used for the entity's REST endpoint; validation errors surface inline on the card and block that card's save while allowing other candidates to be accepted; required fields are `title` and `content` minimum.

---

## HIGH

### H-1 — `updatesToExistingKnowledge` display-only is a UX dead end (FR-11, Section 5)

**What's wrong:** FR-11 says distillation may surface "suggested updates to existing knowledge" — e.g. "this conversation suggests your Insight #7 is now CONFIRMED" or "deprecate Skill #3". The PRD defers applying these to V1.2 and says V1.1 "may display them read-only." The open question of _how_ they're displayed isn't resolved; there's no copy-paste path, no clipboard, no link to the existing entity the user could manually update.

**Why it bites:** If the UI shows "Insight #7 should move to CONFIRMED" with no way to act on it, the user's only recourse is to manually find Insight #7 and update it — defeating the system's purpose and eroding trust. Worse, the developer will interpret "display-only" as just showing a text block, which may look like a bug or broken feature on first use. It's not a coherent V1.1 feature; it's a placeholder that needs a minimum viable interaction.

**Fix:** Either (a) drop `updatesToExistingKnowledge` from the distill output entirely in V1.1 and V1.2 it cleanly, or (b) make the display-only view link directly to the referenced entity's edit page so the user can manually apply the suggestion in one click. Option (b) is the minimum acceptable bar.

---

### H-2 — Principle suggestions: no persistence and no copy affordance specified (FR-10, OQ-3)

**What's wrong:** OQ-3 proposes "a read-only 'Principle suggestion' group in the distill UI that the user can copy into an Insight's content." This remains an open question, resolved only by `[ASSUMPTION]`. There is no specified copy-to-insight affordance, no "create Insight from this principle text" button, and no clipboard action. The group just shows text.

**Why it bites:** This is functionally identical to H-1's dead-end problem. The dev story will produce a text-only display. Users read a principle suggestion and have no action. The feature feels like a stub. The copy-into-insight conversion path — the only workable V1.1 path — is undefined enough that a builder will either skip it (just render text) or implement it wrong (creating an Insight without letting the user confirm the title/content).

**Fix:** Resolve OQ-3 explicitly: specify a "Save as Insight" button on each principle suggestion card that pre-populates a new Insight candidate (source=CONVERSATION, status=DRAFT) inline. This makes the principle path consistent with the other candidate types. Remove OQ-3 from the open-questions list; it must be answered before dev stories are written.

---

### H-3 — Token-limit / large-thread behavior for distillation is unspecified (FR-9, NFR-3)

**What's wrong:** `distillConversation()` analyzes "the thread." Long conversations (50+ message turns, multiple distillation rounds on the same thread) can exceed Claude's context window or produce prohibitively expensive single calls. The PRD is silent on: maximum messages sent to the model, whether a summary/compression step exists, what error the user sees if distillation fails due to context overflow, and whether distillation on a previously-distilled thread re-examines all messages or only new ones since the last distillation.

**Why it bites:** A builder will send the full message history. On a 60-turn thread this may hit 100k+ tokens. The first time a long thread is distilled and the API returns a context-exceeded error (or silently truncates), NFR-2's "degrade to fallback on any error" kicks in and the user gets the offline heuristic output — with no explanation. That's a silent quality degradation masquerading as normal behavior.

**Fix:** Add a constraint: distillation sends at most N messages (e.g. last 30 or ~8k tokens of content), or implements a sliding-window summary. Specify the error surface if context is exceeded (show a warning, not a silent fallback). Specify incremental distillation behavior: does distilling twice on the same thread re-extract everything or only new content?

---

### H-4 — Duplicate / near-duplicate Insight handling is unspecified (FR-13, FR-16)

**What's wrong:** A user who discusses "compounding and patience" in three different conversations will generate similar Insight candidates each time. The PRD never says whether the system detects near-duplicates, warns the user, suggests merging, or just silently creates three separate Insight records.

**Why it bites:** After a few weeks of use the Insights list becomes polluted with near-identical entries. The `relatedPrincipleIds` / `relatedInsightIds` (notably absent from FR-16's schema — there are no `relatedInsightIds`, only `relatedSkillIds`, `relatedActionIds`, etc.) can't even express the relationship. Without deduplication or merge, the "knowledge compounds" promise breaks.

**Fix (minimum):** Add a duplicate-check step in the accept flow: before saving an Insight candidate, query existing Insights for title/tag overlap and surface a "similar Insights exist" warning with links. Exact deduplication can be V1.2. Also add `relatedInsightIds` to the FR-16 schema so that if a user manually links Insights, the data model supports it.

---

## MEDIUM

### M-1 — Conversation deletion is not addressed (FR-2, FR-3)

FR-3 allows reopening conversations but there is no FR for deleting a conversation. After weeks of use the sidebar will fill with dead-end conversations. No spec for what happens to linked Insights/entities if a source conversation is deleted (cascade vs. nullify `relatedConversationIds`).

**Fix:** Add a FR or explicitly note deletion is V1.2 and specify that `conversationId` backlinks on saved entities persist as orphaned references (i.e. delete does not cascade to linked objects).

---

### M-2 — Insight deletion is not addressed (FR-17, FR-18)

FR-18 covers create/edit/status changes including DEPRECATED, but not hard delete. DEPRECATED is a soft-delete substitute but is not called out as such. No spec for what `/insights` shows by default (all statuses? hide DEPRECATED?).

**Fix:** State whether DEPRECATED acts as soft-delete (filtered from default list view) or whether hard delete exists. Default filter behavior for the list view must be specified.

---

### M-3 — Message ordering is implicit, not specified (FR-8)

FR-8 says "reopening a conversation restores the full message history" without specifying ordering. The schema has no explicit `order` column mentioned — it presumably relies on `createdAt` or insert-order. If two messages are created in the same millisecond (streaming response chunks, future feature, or test data) ordering is non-deterministic.

**Fix:** State that messages are ordered by `createdAt ASC` with an auto-incrementing `id` as tiebreaker, and that the schema includes both columns. Trivial but must be explicit.

---

### M-4 — Success metrics are not testable as written (Section 7)

**SM-1:** "over a week of normal use, the count of CONFIRMED/GROWING Insights increases" — not measurable in automated tests; it's a lagging behavioral metric. No baseline for what "healthy" acceptance rate looks like.

**SM-2:** "used at least as often as form-based flows" — there is no usage-tracking infrastructure mentioned (no analytics, no event log). This metric cannot be measured without adding instrumentation that is not in scope.

**SM-3:** "verified by tests" — this is the only testable metric but it just verifies existing behavior.

**Fix:** Replace SM-1/SM-2 with verifiable acceptance criteria (e.g. "distillation from a seed conversation produces ≥1 InvestmentInsight candidate in tests covering both online and offline paths"). Keep SM-3. Note SM-1/SM-2 as qualitative goals, not acceptance criteria.

---

### M-5 — FR-7's "history and Distill remain usable" offline promise is under-specified

FR-7 says when no API key, "history" and "Distill" stay usable. But it does not specify: does the Distill button remain enabled on conversations with no messages yet? What does the offline distill UI look like when the rule-based fallback returns zero candidates (FR-15's "nothing substantial" message)? Does the no-key state persist across page reloads (is it detected server-side or client-side)?

**Fix:** Add a one-line spec: key presence is checked server-side at the `/api/discuss/send` endpoint (404 or 503 with a specific error code); the client reads a `hasApiKey: boolean` flag from a `/api/config` endpoint (already presumably exists for the AIProvider); offline distill works identically to online distill except the response comes from the rule-based path, with no UI distinction needed beyond FR-15's empty-state message.

---

## LOW

### L-1 — FR-4 title auto-generation leaves ambiguity about update timing

"Title is auto-generated when possible (e.g. from the first user message)" — does this mean the title is set immediately on first message send, or only after the assistant responds? If the conversation is closed before the assistant replies, what's the title?

---

### L-2 — `relatedPrincipleIds` in FR-16 schema references an entity that doesn't exist in V1.1

FR-16 includes `relatedPrincipleIds` in the InvestmentInsight schema. InvestmentPrinciple is not a V1.1 entity (it's V1.2). Having a column that always holds an empty array is noise; it also implies FK-validation logic that can't reference a non-existent table.

**Fix:** Remove `relatedPrincipleIds` from the V1.1 schema; add it in the V1.2 migration when the Principle entity ships.

---

### L-3 — Concurrency: two browser tabs distilling the same conversation simultaneously

No mention of request deduplication or locking. Two simultaneous distillations on the same thread could produce duplicate candidates or duplicate saved Insights if the user accepts both results. Single-user mitigates this heavily, but a dev will hit it in test scenarios.

---

### L-4 — Empty state for `/discuss` on first use not specified

No spec for the empty sidebar state (no conversations yet) or the empty message list (new conversation started but no messages sent). These are the first things a new session hits; their absence will be improvised by the builder.

---

## Severity Counts

| Severity  | Count  |
| --------- | ------ |
| Critical  | 2      |
| High      | 4      |
| Medium    | 5      |
| Low       | 4      |
| **Total** | **15** |

---

_Reviewed against: `/Users/phoebez/GitHub/investment-agent/_bmad-output/planning-artifacts/prds/prd-investment-agent-2026-06-27/prd.md` — read-only, no modifications made._
