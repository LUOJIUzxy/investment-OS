---
topic: Investment OS V1.2+ — Advanced Agent Behavior & Knowledge System (6 requirements)
status: requirements captured (not yet planned/implemented)
saved: 2026-06-29
source: user-provided specification
builds_on: V1.1 (/discuss chat, Conversation+ConversationMessage, InvestmentInsight, distillConversation() + distill-review UI)
---

# Investment OS — Advanced Agent & Knowledge System Requirements

## Context

The `/discuss` page already supports free-form conversation with the investment
coach. Knowledge Distillation is triggered separately by the user through a
"Distill Knowledge" button, so the normal first assistant reply does not need to
immediately save structured knowledge.

The agent's conversation quality and memory system should be upgraded in six ways:

1. Stronger abstraction ability
2. Continuous updating of existing knowledge
3. Knowledge graph relationships
4. Coach-style core questioning
5. Confidence scoring
6. Memory loop behavior

**Goal:** make the agent feel less like a generic chatbot and more like a
long-term investment thinking partner that gradually understands the user's
personal investment philosophy, mistakes, principles, and behavioral patterns.

---

## 1. Stronger Abstraction Ability

The agent should not only summarize what the user says. It should abstract from
concrete reflections into deeper mental models, identifying multiple levels:

- raw observation
- personal experience
- investment insight
- investment principle
- operational skill
- broader mental model

**Example.** User says:

> "Compounding is not just about long-term return and continuously adding
> capital. I now understand that one speculative or gambling-like decision can
> interrupt the whole compounding process."

The agent should abstract this into:

- **Observation:** The user noticed that compounding is often described too
  narrowly as a mathematical return process.
- **Insight:** Compounding requires continuity of a disciplined process.
- **Principle:** Protect the compounding process.
- **Skill:** Before making any decision that feels speculative, ask whether it
  preserves or interrupts the compounding process.
- **First-principle abstraction:** Compounding is path-dependent. Long-term
  wealth is not only determined by average returns, but also by avoiding
  irreversible interruptions.
- **Generalized mental model:** Any long-term compounding system — investment,
  career, health, learning, relationships — depends on repeatedly doing the
  right thing and avoiding actions that reset the process.

**Implementation requirement.** Add prompt instructions and helper functions so
the agent can return or internally reason with abstraction layers:

```ts
AbstractionLayer {
  observation?: string
  insight?: string
  principle?: string
  skill?: string
  firstPrinciple?: string
  generalizedMentalModel?: string
}
```

This does not have to be displayed in a rigid format every time, but the agent
should reason this way.

---

## 2. Continuous Updating of Existing Knowledge

Knowledge Distillation should not always create new objects. Before creating a
new Insight, Principle, Skill, or MistakePattern, the system should search
existing knowledge and decide whether to:

- create a new object
- append to an existing object
- revise an existing object
- confirm an existing object
- deprecate an outdated object
- merge with a similar object

**Example.**
New reflection: "Speculative actions interrupt compounding."
Existing insight: "Compounding depends on discipline."
Recommendation: **Update existing insight instead of creating a duplicate.**
Suggested update: "Add: Compounding is not only sustained by discipline, but
also threatened by behavioral interruptions such as speculative decisions."

**Implementation requirement.** Extend `distillConversation()` so it searches
related existing knowledge before returning candidates. Add an update proposal type:

```ts
KnowledgeUpdateProposal {
  targetType: "INSIGHT" | "PRINCIPLE" | "SKILL" | "MISTAKE_PATTERN"
  targetId: string
  targetTitle: string
  updateType: "APPEND" | "REVISE" | "CONFIRM" | "DEPRECATE" | "MERGE"
  proposedChange: string
  reason: string
  confidence: number // 0-100
}
```

The distillation review UI should show: new knowledge candidates, updates to
existing knowledge, possible duplicates, recommended merge targets. The user can
accept, edit, or reject each update.

---

## 3. Knowledge Graph Relationships

Model knowledge as a graph, not isolated records. Objects should be linked with
typed relationships.

```text
Conversation        -> produced     -> InvestmentInsight
InvestmentInsight   -> supports     -> InvestmentPrinciple
InvestmentPrinciple -> implemented_by -> InvestmentSkill
InvestmentAction    -> violated     -> InvestmentSkill
InvestmentReview    -> confirms     -> MistakePattern
```

**Implementation requirement.** Add a generic `KnowledgeLink` entity:

```ts
KnowledgeLink {
  id: string
  sourceType: KnowledgeObjectType
  sourceId: string
  targetType: KnowledgeObjectType
  targetId: string
  relationType: KnowledgeRelationType
  reason?: string
  confidence?: number // 0-100
  createdAt: Date
  updatedAt: Date
}
```

Enums:

```ts
KnowledgeObjectType =
  | "CONVERSATION" | "CONVERSATION_MESSAGE" | "ACTION" | "REVIEW" | "JOURNAL"
  | "INSIGHT" | "PRINCIPLE" | "SKILL" | "MISTAKE_PATTERN" | "DECISION_CHECK"

KnowledgeRelationType =
  | "PRODUCED" | "SUPPORTS" | "CONTRADICTS" | "IMPLEMENTS" | "VIOLATES"
  | "CONFIRMS" | "UPDATES" | "SUPERSEDES" | "RELATED_TO" | "DERIVED_FROM" | "MENTIONS"
```

MVP does not need full graph visualization. But each object detail page should
show: related conversations, insights, principles, skills, actions/reviews,
plus relation type and reason. The search system should be able to use graph
links for context retrieval later.

---

## 4. Coach-Style Core Questioning

The agent should avoid asking too many generic questions at once. A strong coach
identifies the single most important question at the current moment — usually
one sharp, high-leverage question instead of five.

**Example.** User reflection: "One speculative decision can interrupt compounding."

Weak response (checklist): What is your thesis? / max loss? / exit plan? /
emotional state? / strategy?

Better response: **"What is the smallest behavior that could interrupt your
compounding process?"** — it pushes the user toward operationalizing the insight
into a concrete behavioral guardrail.

**Implementation requirement.** Update agent prompt behavior:

- Ask at most 1–2 core questions in normal conversation.
- Prefer the question that best advances the user's thinking.
- Avoid checklist-style interrogation unless the user is explicitly running a
  Decision Check.
- In `/discuss`, behave like a reflective coach, not a form-filling assistant.
- Questions should be specific, concrete, and tied to the user's own words.
- Prefer questions that convert abstract principles into observable behaviors.

Helper concept:

```ts
CoreQuestion {
  question: string
  purpose: string
  relatedKnowledgeObjectIds?: string[]
}
```

---

## 5. Confidence Scoring

All distilled knowledge should include confidence — how strongly the system
believes the knowledge is meaningful and stable for the user (not just how
polished it sounds). It should consider:

- whether the idea appears across multiple conversations
- whether it is supported by actual investment actions or reviews
- whether it links to real mistakes or successful cases
- whether it is still vague or already operationalized
- whether the user explicitly confirmed it
- whether it has been tested over time

Scale (`confidence: number // 0-100`):

```text
0-39:   weak / speculative / too vague
40-69:  promising but needs more evidence
70-89:  meaningful and supported
90-100: highly confirmed by repeated evidence
```

**Example.**
Insight: "Compounding requires process continuity." Confidence: 76%.
Reason: personally meaningful and connects to the user's stated experience, but
still needs to be linked to concrete past investment cases before becoming a
highly confirmed principle.

**Implementation requirement.** Add `confidence` and `confidenceReason` to:
InvestmentInsight, InvestmentPrinciple, InvestmentSkill, MistakePattern,
KnowledgeLink, KnowledgeUpdateProposal.

Add logic in FallbackProvider to assign simple confidence values based on:
number of related objects, specificity of the statement, whether concrete
actions/reviews are referenced, whether the user confirms the candidate. The UI
should show confidence in knowledge detail pages and distillation review.

---

## 6. Agent Memory Loop

The agent should actively use the user's existing knowledge in future
conversations. When the user says something that matches or contradicts existing
insights, principles, skills, or mistake patterns, the agent should surface that
memory.

**Example.**
Previous principle: "Protect the Compounding Process."
Later the user says: "I feel tempted to buy a meme coin because everyone is
making money." Agent should respond:

> This seems connected to your existing principle: Protect the Compounding
> Process. The key question is not whether this asset can go up, but whether this
> decision preserves or interrupts your compounding process. Do you want to
> examine whether this is a thesis-driven decision or a process-breaking impulse?

**Implementation requirement.** Before generating a `/discuss` response, retrieve
relevant memory objects (similar conversations, insights, principles, skills,
mistake patterns, recent actions/reviews if relevant). Use keyword search in MVP;
replace with vector retrieval later.

```ts
retrieveRelevantMemory(input: {
  conversationId?: string
  latestUserMessage: string
  limit?: number
}): Promise<RelevantMemoryContext>

RelevantMemoryContext {
  insights: InvestmentInsight[]
  principles: InvestmentPrinciple[]
  skills: InvestmentSkill[]
  mistakePatterns: MistakePattern[]
  actions: InvestmentAction[]
  reviews: InvestmentReview[]
  conversations: Conversation[]
}
```

Agent response behavior: if relevant memory is found, reference it naturally; do
not overuse memory; only surface it when it directly improves the conversation.
Use memory especially when: the user repeats a previous mistake pattern,
contradicts an existing principle, confirms an existing insight, a new reflection
updates an old idea, or a proposed action violates an existing skill.

Optional response metadata:

```ts
AgentMemoryUsage {
  usedMemoryObjectIds: string[]
  memoryReason: string
}
```

The UI can later show "Referenced memory" under the message.

---

## Implementation Priority

**Phase 1**

- Update `/discuss` prompt: stronger abstraction + coach-style core questioning.
- Add `confidence` / `confidenceReason` to Insight, Principle, Skill, MistakePattern.
- Add `retrieveRelevantMemory()` with keyword-based search.
- Use relevant memory in normal chat responses.

**Phase 2**

- Add `KnowledgeLink` entity.
- Add link creation during Knowledge Distillation.
- Show related knowledge on object detail pages.

**Phase 3**

- Extend `distillConversation()` to propose updates to existing knowledge.
- Add update/merge/confirm/deprecate review UI.
- Add confidence scoring to all distillation candidates and update proposals.

**Phase 4**

- Improve memory loop with graph-based retrieval.
- Add skill/principle evolution history.
- Add optional graph visualization later.

---

## Product Principle

The goal is not to make the agent talk more. The goal is to make every
meaningful conversation improve the user's long-term investment knowledge system.

The agent should help the user move from:

raw experience → abstract insight → stable principle → operational skill → better future decision

Conversation is the input. Knowledge evolution is the product.
