# PRD Quality Review — Investment OS V1.1 — Discuss with Agent

## Overall verdict

This is a tight, purpose-built PRD for a solo tool that knows its own shape. The thesis is clear (conversation as primary entry point → distill → compound knowledge), the scope boundary between V1.1 / V1.2 / V1.3 is explicitly drawn, and the NFRs carry product-specific thresholds rather than boilerplate adjectives. The one area that will cause downstream friction is done-ness clarity: several FRs lack verifiable consequences, which story-writers will have to invent — risking scope creep or under-delivery on the chat/distillation UX. Everything else is adequate-to-strong for a single-operator brownfield tool feeding a BMAD cycle.

---

## Decision-readiness — adequate

The PRD is honest about what it chose and what it deferred. The trade-off between streaming vs. request/response (Non-Goals: "may revisit"), Principle entity in V1.1 vs. V1.2 (§5 + FR-10), and auto-distill vs. explicit-only (OQ-2) are all stated as real choices with a "leaning" and an `[ASSUMPTION]`, not buried as considerations.

OQ-1 and OQ-2 are genuinely open — the leaning is stated but not already answered in the next sentence, so a reviewer who disagrees can push back.

One tension is not surfaced: FR-9/FR-14 assume `distillConversation()` with a rule-based fallback produces useful candidates, but there is no stated floor for what "useful" means in the offline path (no minimum signal threshold, no constraint on candidate count). A reviewer who doubted the fallback's value has nowhere to push back in this PRD.

### Findings

- **medium** Missing trade-off: fallback distillation signal quality (§4.2, FR-14) — FR-14 says the fallback is "conservative — prefers fewer, higher-signal candidates" but gives no testable threshold for "high-signal." What does the reviewer or architect act on if they think the heuristic will produce noise? `[NOTE FOR PM]` recommended here. _Fix:_ Add a `[NOTE FOR PM]` callout naming the open decision: what acceptance rate / candidate count makes the offline fallback "good enough," and who judges.

---

## Substance over theater — strong

No theater found. Single persona (Phoebe) drives every decision — the non-user callout (§2.2) is two sentences that do real work (eliminates auth, collaboration, and multi-user scope in one move). The three JTBDs map 1:1 to the three feature sections (§4.1 chat, §4.2 distillation, §4.3 insight entity). The Vision statement ("conversation-first personal investment second brain") is specific enough that it could not swap into a generic journaling or trading PRD without change. NFRs are product-specific (offline integrity, coach-constraint safety, Zod validation, `tsc` clean). No copied boilerplate.

### Findings

None.

---

## Strategic coherence — strong

The thesis — "conversation is the new primary entry point; distillation turns raw experience into durable structured knowledge" — is stated in §1 and re-enforced by feature ordering (4.1 → 4.2 → 4.3 is the exact thesis arc), by the dashboard CTA reprioritization (FR-20), and by SM-2 (engagement-shift metric validates the thesis, not just activity). SM-1 has an explicit counter-metric (candidate acceptance rate). The MVP scope kind is an experience-evolution scope (not feature-soup), and the scope logic is coherent: the entity that exists only in V1.2 (Principle) is explicitly surfaced-but-not-persisted in V1.1, and the update-existing-knowledge flow is display-only until V1.2 — clean boundary. The roadmap (§11) traces the remaining thesis arc without contradicting V1.1 scope.

### Findings

None.

---

## Done-ness clarity — thin

This is the dimension story-writers will lean on hardest, and it is the weakest section. Most FRs describe capability ("The agent responds as a calm, rational, risk-aware investment coach") but do not name a verifiable consequence an engineer can test. Several examples:

- **FR-3** — "start a new conversation and reopen any previous conversation from a list/sidebar ordered by most-recent activity." Ordering criterion specified; good. But no consequence: what happens if the list is empty? Is there an empty state? Is there a minimum visible count?
- **FR-4** — "title is auto-generated when possible." No verifiable definition of "possible" — engineers will invent a behavior.
- **FR-6** — "The agent responds as a calm, rational, risk-aware investment coach." Fully unverifiable as written. SM-3 catches the safety rail, but the tone quality is untestable.
- **FR-9** — "A Distill Knowledge action is available on a conversation." Available when? After the first message? After N messages? Always? Always-but-greyed? The "only suggest when meaningful signal exists" language is in FR-15, but FR-9 says nothing about the affordance's state before signal exists.
- **FR-11** — "suggested updates to existing knowledge (informational in V1.1; applying updates is V1.2 — V1.1 may display them read-only)." "May display" is ambiguous — is display in scope or not? Story-writers will argue about this.
- **FR-12** — "the user can accept, edit, or discard each candidate independently." No spec of edit affordance depth: full free-text edit, or just title + content? If a candidate is discarded, is it gone or can it be re-shown?

NFRs are the exception: NFR-1 through NFR-4 give specific, testable constraints (offline usability, no buy/sell output, Zod validation, `tsc` 0 errors, `npm run build` clean). These are the best-written section of the PRD.

### Findings

- **high** FR-9 / FR-15 ambiguity — Distill Knowledge affordance state (§4.2) — FR-9 says the action "is available on a conversation" but FR-15 says distillation "only suggests saving when there is meaningful signal." It is unclear whether the button/affordance itself is always visible (greyed, disabled) or conditionally surfaced. A story-writer must invent this. _Fix:_ Add one sentence to FR-9: whether the affordance is always visible (disabled until signal) or conditionally surfaced; reference FR-15 explicitly.
- **high** FR-11 scope ambiguity — "may display" (§4.2) — "V1.1 may display them read-only" is a scope hole. If display is in scope, it belongs in the FR as a SHALL; if it is a nice-to-have, mark it explicitly optional. _Fix:_ Replace "may display" with either "SHALL display read-only" (in scope) or "is out of scope for V1.1" (not in scope).
- **medium** FR-4 — "when possible" is unverifiable (§4.1) — Story-writers need to know what "possible" means for title auto-generation. _Fix:_ Define the condition: e.g. "derived from the first user message (first 60 characters, truncated at word boundary) when that message is ≥10 characters; otherwise the placeholder 'New conversation' is used."
- **medium** FR-6 — Coach-tone is unverifiable (§4.1) — SM-3 covers safety, but the tone/reflection quality has no testable floor. This is acceptable for a solo tool but downstream story-writers will have no acceptance criterion to write. _Fix:_ Either accept this is judgment-driven (note it explicitly) or add a prompt-level constraint note (e.g., "verified by a representative prompt fixture in Vitest" — consistent with SM-3's approach).
- **medium** FR-12 — Edit affordance depth unspecified (§4.2) — "accept, edit, or discard" each candidate. What can "edit" change? What happens to discarded candidates? _Fix:_ Specify: edit = title + content (free-text); discard = permanent removal from the candidate set (not stored, not recoverable).
- **low** FR-3 — Empty state not specified (§4.1) — Minor but will generate a question during story creation. _Fix:_ One sentence: "An empty state is shown when no previous conversations exist."

---

## Scope honesty — strong

Non-Goals (§5) are specific and explicit: each deferred item names which version owns it, and the inline `[NON-GOAL for MVP]` pattern is used naturally in FR-10 ("Principle entity itself is V1.2") and FR-11 ("applying updates is V1.2"). The Assumptions Index (§9) is present and covers all inline `[ASSUMPTION]` callouts. OQ-1 through OQ-3 are real open questions with stated leanings, not rhetorical. The "may revisit" on streaming (§5) names the deferral explicitly.

One minor gap: FR-11's "suggested links" is listed as a distillation output in §4.2 but the V1.1 behavior for suggested links is not stated (are they displayed? suppressed? only `updatesToExistingKnowledge` is called out as display-only). This is a scope ambiguity that leaks into done-ness (flagged above as FR-11 high finding).

### Findings

- **low** Suggested links display behavior unspecified (§4.2, FR-11) — FR-11 names both "suggested links" and "suggested updates to existing knowledge," but only the updates are called out as "display-only in V1.1." The behavior for suggested links is unstated. _Fix:_ Add a parenthetical to FR-11 clarifying whether suggested links are also displayed read-only, suppressed, or deferred to V1.2.

---

## Downstream usability — adequate

This PRD feeds a BMAD architecture → epics/stories → dev-story cycle. For that downstream, the essential requirements are: unambiguous IDs, a Glossary, and FRs that can be extracted cleanly into stories. The PRD passes on IDs (FR-1 through FR-22, SM-1 through SM-3, OQ-1 through OQ-3, NFR-1 through NFR-5 — all contiguous and unique), passes on Glossary (§3 defines the six domain nouns precisely and they are used consistently), and passes on cross-references (§6.1 cites FR ranges, §8 uses OQ IDs). UJ-1 has a named protagonist (Phoebe) and self-contained narrative.

The main downstream friction is the done-ness gaps (flagged above): story-writers will have to invent acceptance criteria for FR-6, FR-9, FR-11, FR-12 — creating scope risk. No broken cross-references found.

### Findings

- **medium** FR-16 relation-id arrays — Glossary does not define `relatedPrincipleIds` (§3 vs §4.3, FR-16) — The Glossary defines InvestmentInsight and Distillation, but does not define InvestmentPrinciple (because it is V1.2). However, FR-16 includes `relatedPrincipleIds` in the entity schema. This creates a dangling reference in V1.1's data model spec: the schema references an entity type that does not exist yet. _Fix:_ Either drop `relatedPrincipleIds` from the V1.1 entity schema (add it in V1.2's PRD), or add a one-line note in §3 or FR-16 that the column is reserved/nullable in V1.1 and populated in V1.2.

---

## Shape fit — strong

This is a single-operator brownfield personal tool feeding a BMAD chain. The PRD has correctly calibrated its shape:

- One persona (not a persona gallery), one UJ (not a UJ library) — appropriate for solo operator.
- FRs are capability specs, not user stories — correct for the internal-tool shape.
- SMs are behavioral/trust metrics (knowledge growth, engagement shift, safety), not consumer-marketing metrics — correct.
- Consumer-marketing dimensions (differentiation, market positioning, revenue) are correctly absent.
- Brownfield callouts are present: FR-4 "inherits the existing system tone/constraints," FR-14 "consistent with existing repos," NFR-4 "reuses existing shared components," NFR-4 "existing Vitest patterns" — all accurate references that would be testable against the existing codebase.
- Over-formalization is absent: the PRD does not have separate stakeholder maps, personas gallery, competitive analysis, or revenue projections. It is lean in the right places.

### Findings

None.

---

## Mechanical notes

- **Glossary drift** — None found. "Conversation," "ConversationMessage," "InvestmentInsight," "Distillation," "Candidate/Draft," and "Three-layer model" are used consistently across FRs, UJs, SMs, and NFRs. "Principle" vs "InvestmentPrinciple" — the PRD uses both; FR-10 uses "InvestmentPrinciple" which is correct; §5 Non-Goals uses "InvestmentPrinciple" consistently. No drift.
- **ID continuity** — FR-1–22, SM-1–3, OQ-1–3, NFR-1–5 all contiguous and unique. No gaps or duplicates found.
- **Assumptions Index roundtrip** — §9 lists five `[ASSUMPTION]` entries. Inline callouts in §8: OQ-1 (`[ASSUMPTION]` first-message title), OQ-2 (`[ASSUMPTION]` explicit-only), OQ-3 (`[ASSUMPTION]` read-only group). The §9 index has five entries; the three OQ-anchored inline assumptions plus single-user/local and no-streaming. All five index entries have corresponding inline behavior described; three of five have explicit inline `[ASSUMPTION]` tags. Minor: the single-user and no-streaming assumptions appear only in §9 without inline `[ASSUMPTION]` tags in the body text where they are used (§2 and §5 respectively). Not a blocker, but the index-to-inline roundtrip is partial.
- **UJ protagonist naming** — UJ-1 names Phoebe inline. Complete.
- **Cross-references** — §6.1 references FR ranges correctly. FR-10 cross-references FR-13; FR-11 cross-references FR-12 implicitly (distillation → candidates). No broken cross-references detected.
- **"May display" in FR-11** — flagged as high finding above; also a mechanical ambiguity (SHALL vs. MAY vs. SHOULD).
