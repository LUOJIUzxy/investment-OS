# Personal Investment Learning Agent — Design Spec

Date: 2026-06-24
Status: Approved design, pre-implementation

## 1. Vision

A personal investment **learning system** (not a generic chatbot, not an advisor). It helps one
user record every investment action, review wins and losses, extract reusable "skills" from real
cases, detect repeated behavioral patterns, and run a rational pre-trade check that surfaces past
lessons before a new decision.

It supports A-shares, US stocks, and Web3, and covers both long-term value investing and
short-term sentiment trading.

The agent acts as a **calm, objective, risk-aware coach**. It never gives direct buy/sell advice,
never predicts prices, and never connects to brokerages. It optimizes for decision discipline,
learning, and mistake prevention.

## 2. Stack & Top-Level Decisions

- **Framework:** Next.js (App Router, TypeScript), full-stack — UI + API route handlers in one app.
- **Persistence:** Prisma ORM over SQLite (local `prisma/dev.db`).
- **AI layer:** A `Provider` abstraction with two implementations chosen at runtime by the presence
  of `ANTHROPIC_API_KEY`:
  - `AnthropicProvider` — calls Claude model `claude-opus-4-8`.
  - `FallbackProvider` — deterministic, rule-based logic implementing the same contracts so the
    entire app is usable offline with no API key.
- **Extra UI (chosen):** Dashboard/home, list + keyword search views, and Markdown export
  (Obsidian-style) for actions, reviews, and skills.

## 3. Project Structure

```
app/
  page.tsx                 Dashboard: counts, recent activity, top skills
  actions/                 record form, list/search, detail view
  reviews/                 review a past action
  skills/                  extract + browse skills
  decision-check/          pre-trade rational checklist + report
  api/
    actions/  reviews/  skills/  decision-checks/  ai/  export/
lib/
  ai/        provider.ts (interface + Anthropic + Fallback), index selector
  storage/   prisma.ts (client) + repositories per entity
  prompts/   record.ts, review.ts, extractSkill.ts, decisionCheck.ts (+ shared system/tone)
  search/    index.ts — findSimilarActions/findSimilarSkills (keyword now, vector later)
  types.ts   shared enums + DTOs
prisma/
  schema.prisma + migrations + dev.db
```

## 4. Data Model (Prisma → SQLite)

Enums (stored as strings for SQLite portability):

- `Market`: A_SHARES | US_STOCKS | WEB3 | OTHER
- `ActionType`: BUY | SELL | HOLD | WATCH | REBALANCE | OTHER
- `StrategyType`: LONG_TERM_VALUE | SHORT_TERM_SENTIMENT | EVENT_DRIVEN | PORTFOLIO_ALLOCATION | OTHER
- `Classification`: PLANNED | EMOTIONAL | UNCLEAR
- `Recommendation`: PROCEED_WITH_PLAN | REDUCE_POSITION | WAIT | CLARIFY_THESIS | AVOID_IMPULSIVE_ACTION

Entities:

- **Asset** — id, name, ticker?, market, createdAt. (Deduplicated by ticker+market when present.)
- **Tag** — id, name (unique). m:n with `InvestmentAction` and `InvestmentSkill`.
- **InvestmentAction** — id, assetId→Asset, market, actionType, strategyType, time, positionSize?,
  entryPrice?, targetPrice?, reason?, marketContext?, emotionalState?, expectedOutcome?,
  stopLoss?, takeProfit?, confidence?(1–5), notes?, tags(m:n), createdAt, updatedAt.
  Has optional 1:1 `InvestmentReview`.
- **InvestmentReview** — id, actionId→Action (unique), actualOutcome?, priceMovement?,
  thesisCorrect?(bool), whatWentRight?, whatWentWrong?, behavioralMistakes?, externalFactors?,
  couldBeBetter?, lesson?, score?(1–10), shouldBecomeSkill(bool), createdAt.
- **InvestmentSkill** — id, name, market, strategyType, scenario?, triggerConditions?,
  positiveExample?, negativeExample?, executionRule?, riskWarning?, invalidationCondition?,
  relatedCaseIds(JSON string[] of action ids), confidence?(1–5), tags(m:n), createdAt, updatedAt.
- **DecisionCheck** — id, proposed decision inputs (asset/market/strategy/size/thesis/etc. as JSON
  - key columns), report fields: summary, similarCaseIds(JSON), relevantSkillIds(JSON),
    riskFlags(JSON string[]), missingAssumptions(JSON string[]), suggestedQuestions(JSON string[]),
    rationalityScore(1–10), classification(enum), recommendation(enum), createdAt.
- **UserProfile** — id (singleton), displayName?, methodologyNotes?, riskTolerance?, updatedAt.

JSON-string columns are used for arrays to stay within SQLite without extra join tables where the
data is report-output rather than queried relationally. Repositories serialize/deserialize.

## 5. AI Layer & Prompts

`lib/ai/provider.ts` defines:

```ts
interface AIProvider {
  completeRecord(
    input,
  ): Promise<{
    followUpQuestions: string[];
    suggestedFields: Partial<Action>;
    summary: string;
  }>;
  reviewAction(
    action,
    review,
  ): Promise<{
    mismatches: string[];
    insights: string[];
    suggestedLesson: string;
  }>;
  extractSkill(action, review): Promise<SkillDraft>;
  decisionCheck(input, context): Promise<DecisionReport>;
}
```

- `getProvider()` returns `AnthropicProvider` when `ANTHROPIC_API_KEY` is set, else `FallbackProvider`.
- Prompts live in `lib/prompts/` and share a **system/tone** preamble enforcing: calm, objective,
  direct, risk-aware, non-hype, non-predictive; never output direct buy/sell instructions; always
  probe thesis, invalidation, max acceptable loss, planned-vs-emotional, prior mistakes,
  value-vs-sentiment, exit plan.
- Anthropic calls request strict JSON; responses validated with Zod, falling back to the rule-based
  path on parse failure so a flaky model never breaks a screen.
- **FallbackProvider** logic:
  - _Record:_ detect empty required-ish fields → generate concrete follow-up questions; build a
    one-line summary.
  - _Review:_ diff review vs original (e.g. expectedOutcome vs actualOutcome, confidence vs score,
    stopLoss defined but behavioralMistakes mention "held past stop") → mismatch list + templated
    lesson.
  - _Extract skill:_ template a specific, scenario-anchored skill from the action+review fields.
  - _Decision check:_ classify market/strategy from inputs; call `search/` for similar actions &
    skills; flag missing stopLoss/invalidation/exit/positionSize; match against prior losing cases
    (review.score low / thesisCorrect false) with same asset/market/strategy; compute a rationality
    score from completeness + emotional-state signals; pick a recommendation.

## 6. Search

`lib/search/index.ts` exposes `findSimilarActions(query, opts)` and `findSimilarSkills(query, opts)`
returning ranked results. MVP implementation: normalized keyword/tag/asset/market/strategy matching
with simple scoring. The interface (query in, scored results out) is shaped so a vector/embedding
backend can replace the internals later without changing callers (RAG-ready).

## 7. Core Workflows (the four entry points)

1. **Record an action** — form with all spec fields → POST creates Action (+Asset/Tags). AI returns
   follow-up questions for missing fields, shown inline; user can answer and resubmit.
2. **Review an action** — pick an action → review form → AI compares review to original record and
   highlights expectation-vs-reality mismatches; saves Review; offers "make this a skill".
3. **Extract a skill** — from a reviewed action (or manually) → AI drafts the full skill schema →
   user edits → save. Skill links back to related case ids.
4. **Pre-decision check** — user enters a proposed decision → AI identifies market/strategy, pulls
   similar past cases + relevant skills, flags historical failure-pattern matches, lists missing
   assumptions & suggested questions, checks size/stop/invalidation/exit, classifies
   planned/emotional/unclear, and outputs a structured report with a rationality score and a
   recommendation from the fixed set. Saved as a DecisionCheck.

## 8. UI

- **Dashboard** (`/`): total actions/reviews/skills, recent actions, top skills, quick links.
- **Actions** (`/actions`): searchable/filterable list; `/actions/new`; `/actions/[id]` detail with
  review status and "review"/"extract skill" actions.
- **Reviews**: created from an action; visible on the action detail.
- **Skills** (`/skills`): searchable list; `/skills/new` (manual or from case); `/skills/[id]`.
- **Decision check** (`/decision-check`): input form + rendered report; history list.
- Styling: clean, calm, neutral palette consistent with coach tone; no hype visuals.

## 9. Markdown Export

`GET /api/export?type=action|review|skill|all` returns Obsidian-style Markdown (frontmatter +
sections). A dashboard button downloads a combined vault-style bundle. Pure read; no external sync.

## 10. Constraints Honored

No real trading, no brokerage connection, no price prediction, no direct buy/sell commands, not
optimized for short-term profit prediction. The system optimizes for decision discipline, learning,
and mistake prevention.

## 11. Future Roadmap (architecture stays ready for)

Vector search/RAG over cases+skills (search interface already abstracted), market-data integration,
portfolio tracking, Web3 wallet observation, daily/weekly journal, automatic pattern detection, risk
dashboard, personal rule engine, Obsidian/Notion sync, multi-agent debate before major decisions.

## 12. Testing

- Unit tests for repositories (CRUD + serialization round-trips) on a temp SQLite db.
- Unit tests for `FallbackProvider` (deterministic, no network) covering all four flows.
- Unit tests for `search` scoring.
- A smoke test that each API route returns the expected shape using the FallbackProvider.
