# Investment OS — Design Spec v2

Date: 2026-06-24
Status: Approved design (v2), pre-implementation

## 1. Vision

Investment OS is a personal investment **operating system / second brain** for a single investor —
not a trading tool, portfolio tracker, or chatbot. It improves decision quality by turning real
investment experience into reusable knowledge.

It captures: investment actions, reviews, market thinking, skills/rules, behavioral mistakes, and
decision patterns. Over time it becomes a personalized investment memory and reasoning engine that
prevents repeated mistakes and reinforces successful behavior.

Supports A-shares, US equities, Web3; long-term value investing and short-term sentiment trading.

The agent is a **calm, objective, rational coach**: never predicts prices, never gives direct
buy/sell advice, optimizes for learning, discipline, and long-term decision quality.

### Learning Flywheel

Record Action → Review → Skill Extraction → Pattern Detection → Decision Check → Better Action.
The goal is to **compound decision quality**, not maximize short-term profit.

## 2. Stack & Top-Level Decisions

- **Framework:** Next.js (App Router, TypeScript), full-stack (UI + API route handlers).
- **Persistence:** Prisma ORM over SQLite (`prisma/dev.db`).
- **AI layer:** `AIProvider` abstraction selected at runtime by `ANTHROPIC_API_KEY`:
  - `AnthropicProvider` — Claude model `claude-opus-4-8`, strict-JSON responses validated with Zod.
  - `FallbackProvider` — deterministic rule-based logic implementing the same contracts; the whole
    app works offline with no key. AI parse failures fall back to this path per-call.

## 3. MVP Scope — phased build (decided 2026-06-24)

**Build order:** ship **V1 first** as a working app, then add **V1.5** in a second pass.

- **V1 (this implementation plan):** Record Action, Review Action, Extract Skill (incl. versioning),
  Decision Check (traffic-light), Cockpit Dashboard, Search, Settings.
- **V1.5 (next plan):** Investment Journal, Mistake Pattern Engine, Markdown Export.

Note: the data model, AI interface, and search/pattern interfaces are all built in V1 so V1.5 is
additive (schema includes Journal/MistakePattern tables from the first migration; dashboard
"Today's Focus" / "Top Mistakes" render empty-state until the engine lands in V1.5).
**Pattern Engine depth (when built):** seeded deterministic rule registry **plus** optional
AI-suggested novel patterns.

In scope across V1 + V1.5:

1. Record Action
2. Review Action
3. Extract Skill (with **skill evolution / versioning**)
4. Decision Check (with **traffic-light** Green/Yellow/Red)
5. Investment Journal
6. Mistake Pattern Engine (rule-based detection over recorded data)
7. Cockpit Dashboard
8. Search (keyword + filters, RAG-ready interface)
9. Markdown Export (single doc, vault bundle, Obsidian folder structure)
10. Settings (UserProfile)

Out of scope now (later roadmap): embeddings/RAG, market data, portfolio tracking, Web3 wallet
observation, multi-agent debate, automatic thesis tracking. Architecture stays ready for them.

## 4. Project Structure

```
app/
  page.tsx                 Cockpit dashboard
  actions/  actions/new  actions/[id]
  reviews/                 (review created from an action)
  skills/   skills/new   skills/[id]
  decision-check/
  journal/  journal/[id]
  patterns/
  search/
  settings/
  api/
    actions/ reviews/ skills/ decision-checks/ journal/ patterns/ search/ ai/ export/ profile/
lib/
  ai/        provider.ts (interface + Anthropic + Fallback), index selector
  storage/   prisma.ts + repositories per entity
  prompts/   record, review, extractSkill, decisionCheck, journal (+ shared system/tone)
  patterns/  engine.ts (rule-based mistake detection + scoring)
  search/    index.ts (keyword/filter now, vector later)
  export/     markdown.ts (entity -> md, vault bundler)
  types.ts   shared enums + DTOs
prisma/      schema.prisma + migrations + dev.db
```

## 5. Data Model (Prisma → SQLite)

Enums (stored as strings):

- `Market`: A_SHARES | US_STOCKS | WEB3 | OTHER
- `ActionType`: BUY | SELL | HOLD | WATCH | REBALANCE | OTHER
- `StrategyType`: LONG_TERM_VALUE | SHORT_TERM_SENTIMENT | EVENT_DRIVEN | PORTFOLIO_ALLOCATION | OTHER
- `Classification`: PLANNED | EMOTIONAL | UNCLEAR
- `Recommendation`: PROCEED_WITH_PLAN | REDUCE_POSITION | WAIT | CLARIFY_THESIS | AVOID_IMPULSIVE_ACTION
- `TrafficLight`: GREEN | YELLOW | RED
- `Severity`: LOW | MEDIUM | HIGH

Entities:

- **Asset** — id, name, ticker?, market, createdAt. Dedup by ticker+market when present.
- **Tag** — id, name(unique). m:n with actions, skills, journals.
- **InvestmentAction** — id, assetId→Asset, market, actionType, strategyType, time, positionSize?,
  entryPrice?, targetPrice?, reason?, marketContext?, emotionalState?, expectedOutcome?, stopLoss?,
  takeProfit?, confidence?(1–5), notes?, tags(m:n), createdAt, updatedAt; optional 1:1 Review;
  m:n MistakePattern (via join, "patterns observed in this action").
- **InvestmentReview** — id, actionId→Action(unique), actualOutcome?, priceMovement?,
  thesisCorrect?(bool), whatWentRight?, whatWentWrong?, behavioralMistakes?, externalFactors?,
  couldBeBetter?, lesson?, score?(1–10), shouldBecomeSkill(bool), createdAt.
- **InvestmentSkill** — id, name, market, strategyType, scenario?, triggerConditions?,
  positiveExample?, negativeExample?, executionRule?, riskWarning?, invalidationCondition?,
  relatedCaseIds(JSON id[]), confidence?(1–5), tags(m:n), **version(int, default 1),
  previousVersionId?(self-relation), evolutionNotes?**, createdAt, updatedAt.
  Skill evolution: editing into a new version creates a new row with version+1 and
  previousVersionId pointing at the prior row, preserving history.
- **DecisionCheck** — id, proposed inputs (asset?, market, strategyType, positionSize?, thesis?,
  stopLoss?, invalidation?, exitPlan?, emotionalState?, rawInput JSON), report: summary,
  similarCaseIds(JSON), relevantSkillIds(JSON), matchedPatternIds(JSON), riskFlags(JSON string[]),
  missingAssumptions(JSON string[]), suggestedQuestions(JSON string[]), rationalityScore(1–10),
  classification(enum), **trafficLight(enum)**, recommendation(enum), createdAt.
- **InvestmentJournal** — id, title, date, marketView?, macroThoughts?, sectorThoughts?,
  mistakesThisWeek?, lessonsThisWeek?, newIdeas?, tags(m:n), createdAt, updatedAt.
- **MistakePattern** — id, key(unique slug e.g. "fomo_chasing"), name, description?, severity(enum),
  occurrenceCount(int), cumulativeImpact?(float, signed est. loss), lastSeen?(date),
  relatedActions(m:n InvestmentAction), createdAt, updatedAt.
- **UserProfile** — id(singleton), displayName?, methodologyNotes?, riskTolerance?, updatedAt.

JSON-string columns hold report-output arrays (ids/flags/questions) not queried relationally;
repositories serialize/deserialize. Relations that ARE queried (tags, action↔pattern) use join tables.

## 6. Mistake Pattern Engine (`lib/patterns/engine.ts`)

A deterministic detector run after each Review (and re-runnable across all data). It scans
actions+reviews for known behavioral signatures and upserts `MistakePattern` rows, linking actions.

Seeded pattern rules (extensible registry, each a predicate over action+review):

- `fomo_chasing` — emotionalState ∈ {fomo, excited} AND strategy SHORT_TERM_SENTIMENT AND
  (no stopLoss OR confidence high) AND review thesisCorrect=false.
- `averaging_down_losers` — multiple BUY actions on same asset with falling entryPrice and a
  losing review.
- `ignoring_stop_loss` — stopLoss defined AND review.behavioralMistakes/whatWentWrong mention
  holding past stop (keyword) OR actualOutcome worse than stopLoss.
- `overconfidence_after_wins` — confidence≥4 following a recent high-score win on same
  strategy, then review.score low.
- `revenge_trading` — action shortly after a losing review on same asset/strategy with
  emotionalState ∈ {angry, frustrated}.
- `chasing_momentum` — SHORT_TERM_SENTIMENT BUY with marketContext mentioning breakout/high-volume
  and failed thesis.

For each match: occurrenceCount++, lastSeen=action.time, cumulativeImpact += estimated impact
(from priceMovement/positionSize when available), severity from frequency×impact. AI provider may
additionally suggest novel pattern names from free-text (validated, optional). The cockpit and
decision-check both read these rows.

## 7. AI Layer & Prompts

`AIProvider` interface:

```ts
completeRecord(input): { followUpQuestions[]; suggestedFields; summary }
reviewAction(action, review): { mismatches[]; insights[]; suggestedLesson }
extractSkill(action, review): SkillDraft
decisionCheck(input, context): DecisionReport   // includes trafficLight + recommendation
summarizeJournal(entry): { themes[]; linkedSkillSuggestions[] }
```

Shared system/tone preamble enforces: calm, objective, direct, risk-aware, non-hype, non-predictive;
never direct buy/sell; always probe thesis, invalidation, max acceptable loss, planned-vs-emotional,
prior mistakes, value-vs-sentiment, exit plan. Fallback implements every method rule-based.

## 8. Search (`lib/search/index.ts`)

`search(query)` where query supports: keyword (free text), dateRange, market, strategyType, tags,
minReviewScore/maxReviewScore, thesisCorrect, minConfidence, mistakePatternKey, entity types to
include. Returns ranked, typed results (action/skill/journal/pattern). MVP = normalized
keyword/field matching + scoring behind a stable interface so a vector/embedding backend can replace
internals later (RAG-ready). Example queries supported: "Web3 losing trades", "FOMO mistakes",
"confidence>=4 but failed thesis", "decisions during bull markets".

## 9. Cockpit Dashboard (`/`)

Sections (not an admin panel — an investment cockpit):

- **Today's Focus** — most dangerous current behavioral risk: top recent MistakePattern (by recent
  frequency × severity) + its related skill, phrased as a calm reminder.
- **Pending Reviews** — actions with no Review yet.
- **Top Mistakes** — patterns ranked by occurrence count, cumulative impact, recent frequency.
- **Strategy Performance** — grouped by strategy type: reviewed cases, thesis accuracy (% true),
  avg review score, confidence calibration (avg confidence vs avg score).
- **Recent Skills** — newly created/updated skills (latest versions).
- **Quick Actions** — Record / Review / Extract Skill / Decision Check / Write Journal.

## 10. Decision Check UX

Report renders a traffic light:

- **Green** — no major historical mistake pattern detected.
- **Yellow** — important assumptions missing (size/stop/invalidation/exit/thesis).
- **Red** — matches a previous high-loss behavioral pattern.
  Plus: summary, similar past cases, relevant skills, risk flags, missing assumptions, suggested
  questions, rationality score, classification, recommendation (from the fixed set).

## 11. Markdown Export (`/api/export`)

Per entity (action/review/skill/journal/pattern) → Obsidian-style Markdown (frontmatter + sections).
Modes: single document, vault bundle (zip), Obsidian-compatible folder structure (zip with
`/Actions`, `/Reviews`, `/Skills`, `/Journal`, `/Patterns`). Pure read; no external sync.

## 12. Constraints Honored

No real trading, no brokerage, no price prediction, no direct buy/sell commands; not optimized for
short-term profit prediction. Optimizes for decision discipline, learning, mistake prevention.

## 13. Future Roadmap

- **V2:** embeddings, semantic search, RAG, weekly reflection.
- **V3:** personal rule engine, market data, portfolio tracking, Web3 wallet observation.
- **V4:** multi-agent investment debate, thesis tracking, automatic pattern discovery, long-term
  investment memory system.

Final vision: a personalized investment reasoning system that remembers every lesson, mistake, and
insight, and helps make better decisions over decades.

## 14. Testing

- Repository CRUD + JSON serialization round-trips on a temp SQLite db.
- `FallbackProvider` deterministic tests for all five AI methods.
- `patterns/engine` tests: each seeded rule fires on a crafted case and not on a clean one;
  occurrence/impact accumulation.
- `search` scoring + filter tests.
- API smoke tests per route using FallbackProvider.
