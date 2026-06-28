# Investment OS

A personal investment learning system — a second brain for a single investor.

Not a trading tool, portfolio tracker, or chatbot. Investment OS improves decision quality by turning real investment experience into reusable knowledge. It captures actions, reviews, market thinking, extracted skills, and behavioral patterns, becoming a personalized investment memory that prevents repeated mistakes and reinforces disciplined behavior.

Supports A-shares, US equities, and Web3. Suitable for long-term value investing and short-term sentiment trading.

As of **V1.1**, Investment OS is **conversation-first**: the main entrance is **Discuss with Agent** (`/discuss`). You talk freely with a calm investment coach about reflections, mistakes, mental models, and decisions, and the agent **distills** that raw experience into structured, reviewable knowledge — Insights, Skills, Journal entries, and more — that you accept before it is saved. The form-based flows remain for precise input.

> **Not financial advice.** Investment OS never predicts prices, never issues direct buy or sell commands, and is not optimized for short-term profit. It optimizes for decision discipline, learning, and long-term decision quality.

---

## Learning Flywheel

```
Discuss / Record → Review → Distill / Extract → Pattern Detection → Decision Check → Better Action
```

Each cycle compounds your decision quality. The three knowledge layers — **Experience** (actions, reviews, journals, conversations) → **Knowledge** (insights, skills, mistake patterns) → **Decision** (decision checks) — turn raw experience into a personalized reasoning system that remembers every lesson, mistake, and insight over decades.

---

## Setup

**Prerequisites:** Node 22+

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.example .env
# Optionally add ANTHROPIC_API_KEY to .env to enable Claude AI responses.
# Leave it unset to use the offline rule-based fallback — the full app works without a key.

# 3. Create the database
npx prisma db push        # creates prisma/dev.db

# 4. (Optional) Seed sample data
npm run db:seed

# 5. Run the development server
npm run dev
# Open http://localhost:3000
```

**Run tests:**

```bash
npm test
```

### Offline vs. AI mode

| Condition                 | Behavior                                                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY` unset | Rule-based FallbackProvider — fully deterministic, no network                                                              |
| `ANTHROPIC_API_KEY` set   | AnthropicProvider using `claude-opus-4-8` with Zod-validated JSON responses; falls back to rule-based on any parse failure |

---

## Data Model

| Entity                  | Description                                                                                                                                                                                                                                                                                                                       |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Asset**               | A tradeable instrument (name, optional ticker, market). Deduplicated by ticker + market.                                                                                                                                                                                                                                          |
| **Tag**                 | A freeform label. Many-to-many with actions and skills.                                                                                                                                                                                                                                                                           |
| **InvestmentAction**    | A recorded investment move: asset, market, action type, strategy, entry details, emotional state, confidence, position size, stop-loss, expected outcome, notes.                                                                                                                                                                  |
| **InvestmentReview**    | A post-mortem on an action: actual outcome, thesis correctness, what went right/wrong, behavioral mistakes, lesson, score (1–10). One-to-one with action.                                                                                                                                                                         |
| **InvestmentSkill**     | A reusable rule or pattern extracted from experience: name, market, strategy, trigger conditions, execution rule, risk warning, invalidation condition. Versioned — editing creates a new row with an incremented version and a `previousVersionId` pointer, preserving history.                                                  |
| **DecisionCheck**       | A pre-trade rationality check: proposed inputs, traffic-light result (GREEN/YELLOW/RED), rationality score (1–10), risk flags, missing assumptions, suggested questions, recommendation from a fixed set.                                                                                                                         |
| **InvestmentJournal**   | A dated journal entry: market view, macro/sector thoughts, mistakes and lessons this week, new ideas. Supports AI-generated summaries via `summarizeJournal`.                                                                                                                                                                     |
| **MistakePattern**      | A named behavioral pattern (e.g. FOMO chasing, ignoring stop-loss) with occurrence count, cumulative impact, and severity. Detected automatically by the rule engine after each review; AI can also suggest novel patterns.                                                                                                       |
| **Conversation**        | _(V1.1)_ A persisted Discuss thread (auto-titled from the first message). Holds **no** forward links to knowledge — knowledge objects own the backlink, so deleting a conversation never deletes distilled knowledge.                                                                                                             |
| **ConversationMessage** | _(V1.1)_ A message in a thread (USER / ASSISTANT / SYSTEM), ordered by creation time.                                                                                                                                                                                                                                             |
| **InvestmentInsight**   | _(V1.1)_ A distilled mental model / belief / cognitive upgrade — more abstract than a Skill. Has a `source` (CONVERSATION / TRADE_REVIEW / JOURNAL / READING / MARKET_OBSERVATION / MANUAL) and a `status` (DRAFT → GROWING → CONFIRMED → DEPRECATED), confidence, tags, and relation links back to conversations/skills/actions. |
| **UserProfile**         | Singleton profile: display name, methodology notes, risk tolerance. A personal knowledge store — not yet fed into the AI prompt during decision checks (planned for V2).                                                                                                                                                          |

---

## Core Workflows

### Discuss with Agent (`/discuss`) — the main entrance _(V1.1)_

Talk freely with the investment coach about reflections, mistakes, mental models, market observations, or a decision you're weighing. Conversations are thread-based and saved locally; start new ones or reopen past ones from the sidebar. The agent responds as a calm, rational, risk-aware coach — never buy/sell advice, never price predictions.

**Chat requires `ANTHROPIC_API_KEY`** (a clear in-UI notice appears and sending is disabled when it's unset); the rest of the page — history and distillation — keeps working offline.

### Knowledge Distillation _(V1.1)_

On a conversation, click **Distill Knowledge**. The agent analyzes the thread (over a bounded recent-message window) and returns **candidates grouped by type** — Insights, Skills, Journal entries, Mistake patterns, plus Action/Review candidates and suggested links/updates. Nothing is auto-saved: you **accept, edit, or discard** each candidate. Accepted **Insights record a backlink** to the source conversation (`relatedConversationIds`); Skills and Journals are saved without a conversation backlink in V1.1 (the `InvestmentInsight` entity is the one that carries provenance — extending it to other types is on the roadmap). Action/Review candidates open the existing forms pre-filled. Distillation has a deterministic offline fallback (conservative heuristic extraction), so it works with no API key.

### Insights (`/insights`) _(V1.1)_

Browse, filter (status / source / tag), create, edit, and delete distilled insights. Each has a status you advance over time (DRAFT → GROWING → CONFIRMED → DEPRECATED) and links to related knowledge. The cockpit surfaces **Latest Insights** so knowledge growth is visible.

### Record Action (`/actions/new`)

Capture an investment move before or immediately after it happens. Fill in asset, market, strategy, entry price, position size, stop-loss, expected outcome, emotional state, and confidence. The AI layer suggests follow-up questions for any missing fields and confirms what you recorded.

### Review Action (`/actions/[id]` → `/reviews/[id]`)

After an outcome is known, open an action and write a post-mortem: was the thesis correct, what went right, what went wrong, behavioral mistakes made, and a lesson for next time. Score it 1–10. Mark it for skill extraction if it contains a reusable pattern.

### Extract Skill (`/skills/new`)

Pull a reusable rule from a reviewed action. The AI drafts a structured skill (name, scenario, trigger conditions, execution rule, risk warning, invalidation condition). Save it as v1; future revisions create v2, v3, etc., with the version chain preserved. Skills are surfaced during decision checks.

### Decision Check (`/decision-check`)

Before making a move, run a pre-trade rationality check. Provide the proposed market, strategy, thesis, stop-loss, invalidation condition, exit plan, and emotional state. The system:

- Searches similar past actions and relevant skills
- Identifies past failure patterns
- Flags missing assumptions and risk signals
- Returns a **traffic-light report**:
  - **GREEN** — no major historical mistake pattern detected
  - **YELLOW** — important assumptions missing (position size, stop-loss, invalidation, exit plan, or thesis)
  - **RED** — matches a prior high-loss behavioral pattern, or elevated emotional state with no stop-loss
- Outputs a rationality score (1–10) and a recommendation from a fixed set:
  `PROCEED_WITH_PLAN | REDUCE_POSITION | WAIT | CLARIFY_THESIS | AVOID_IMPULSIVE_ACTION`
  — never a direct buy or sell instruction.

### Dashboard (`/`)

The Investment Cockpit leads with **Discuss with Agent** as the primary call-to-action and shows: today's behavioral focus (top recent mistake pattern), **Latest Insights** _(V1.1)_, pending reviews, strategy performance (thesis accuracy, avg score, avg confidence by strategy type), recent skills, and quick-action buttons (Discuss first).

### Search (`/search`)

Full-text keyword search plus structured filters: market, strategy type, tags, review score range, min confidence, thesis correctness, and entity type (actions / skills). The interface is RAG-ready — keyword scoring today, vector/embedding backend ready to drop in later.

### Journal (`/journal`)

Write dated market journal entries: overall market view, macro/sector thoughts, mistakes and lessons from the week, and new investment ideas. The AI can generate a concise summary of each entry (requires `ANTHROPIC_API_KEY`; the offline fallback produces a brief rule-based summary).

### Patterns (`/patterns`)

View the mistake patterns the engine has detected across your reviews. Patterns are ranked by severity and occurrence count. After each review is saved, the engine automatically re-evaluates all six built-in rules (FOMO chasing, averaging down on losers, ignoring stop-loss, overconfidence, revenge trading, momentum chasing) and upserts the relevant pattern records. The cockpit's **Today's Focus** and **Top Mistakes** widgets draw from these records. The AI can also suggest novel patterns not covered by the built-in rules.

### Export (`/export`)

Download your entire investment knowledge base as Markdown. Two modes:

- **Vault (.zip)** — one file per entity organised into folders, ready to drop into an Obsidian vault.
- **Single document** — all data (or a specific entity type) concatenated into one portable `.md` file.

Exports are generated fresh on each download from the local SQLite database. No data leaves your machine.

### Settings (`/settings`)

Set your display name, risk tolerance, and methodology notes (your personal rulebook). These settings are a personal knowledge store — methodology notes are not yet fed into the AI prompt during decision checks (planned for V2).

---

## Architecture

```
Next.js 15 App Router (TypeScript)
  ↓ RSC + route handlers
Prisma ORM → SQLite (prisma/dev.db)
  ↓
lib/ai/          AIProvider abstraction
  ├── AnthropicProvider  (claude-opus-4-8, Zod-validated JSON)
  └── FallbackProvider   (deterministic rule-based, no network)
lib/search/      Keyword + filter search, RAG-ready interface
lib/storage/     Repository functions per entity
lib/export/      markdown.ts — single-doc + Obsidian vault zip (jszip)
lib/patterns/    Rule registry (6 built-in rules), recompute hook, AI suggestions
lib/prompts/     Prompt templates (record, review, extractSkill, decisionCheck, journal, patterns)
app/api/         REST route handlers (actions, reviews, skills, decision-checks, search, profile,
                 journal, patterns, export)
```

The AI abstraction is selected at startup by `getProvider()` in `lib/ai/index.ts`. All AI methods (`completeRecord`, `reviewAction`, `extractSkill`, `decisionCheck`, `summarizeJournal`, `suggestPatterns`) are implemented by both providers under the same interface, so the app is fully functional offline.

---

## Project Structure

```
app/
  page.tsx                  Cockpit dashboard
  actions/                  List, new, detail
  reviews/[id]/             Review form (linked from action)
  skills/                   List, new, detail (with version history)
  decision-check/           Pre-trade rationality check form + report
  journal/                  Journal list + new entry + detail (with AI summarize)
  patterns/                 Mistake pattern list + recompute
  export/                   Export page (vault zip + per-type single-doc links)
  search/                   Search UI
  settings/                 UserProfile settings
  components/               Shared UI (Card, Field, TrafficLight, Nav)
  api/                      REST handlers
lib/
  ai/                       provider.ts, anthropic.ts, fallback.ts, index.ts
  storage/                  prisma.ts + repositories (actions, reviews, skills, profile,
                            journal, patterns)
  search/                   index.ts (keyword/filter search)
  export/                   markdown.ts (single-doc + Obsidian vault zip)
  patterns/                 rules.ts (rule registry + recompute hook)
  prompts/                  Prompt builders
  types.ts                  Shared enums, Zod schemas, DTOs
  dashboard.ts              Dashboard data aggregation
  client.ts                 Browser-side fetch helpers
prisma/
  schema.prisma             Full schema (all V1 + V1.5 + V1.1 tables)
  seed.ts                   Optional sample data
tests/
  storage/                  Repository CRUD tests
  ai/                       FallbackProvider deterministic tests
  search/                   Keyword/filter scoring tests
  api/                      Route smoke tests
  ui/                       React component tests (Testing Library)
```

---

## Roadmap

### V1 ✓ (complete)

Record Action, Review Action, Extract Skill with versioning, Decision Check with traffic-light, Cockpit Dashboard, Search with RAG-ready interface, Settings/UserProfile. Offline fallback provider. ~103 tests.

### V1.5 ✓ (complete)

Investment Journal (market/macro notes, weekly lessons, AI-generated summary), Mistake Pattern Engine (six built-in rules: FOMO chasing, averaging down on losers, ignoring stop-loss, overconfidence, revenge trading, momentum chasing; auto-detection after each review; AI-suggested novel patterns; cockpit Today's Focus + Top Mistakes wired to live data), Markdown/Obsidian export (single-document per type + full vault `.zip` via `jszip`), Export UI at `/export`. ~182 tests.

### V1.1 ✓ (complete) — conversation-first

**Discuss with Agent** (`/discuss`): thread-based, persisted chat with the coach (chat requires `ANTHROPIC_API_KEY`). **Knowledge Distillation**: `distillConversation` turns a thread into reviewable candidates (Insights / Skills / Journals / Mistake patterns / Actions / Reviews) you accept, edit, or discard — accepted Insights record a conversation backlink (`relatedConversationIds`; other content types are saved without one in V1.1); Action/Review candidates open pre-filled forms; deterministic offline fallback. New **InvestmentInsight** entity + `/insights` views. Cockpit reprioritized around Discuss + Latest Insights. ~238 tests.

### V1.2 (next)

Investment Principle entity + `/principles`; apply update-existing-knowledge from distillation; cross-object search over conversations and insights.

### V1.3

Richer mistake-pattern extraction from chat, skill evolution from conversation, weekly reflection generation.

### V2

Embeddings, semantic/vector search, RAG-powered decision context.

### V3

Personal rule engine, market data integration, portfolio tracking, Web3 wallet observation.

### V4

Multi-agent investment debate, automatic thesis tracking, novel pattern discovery, long-term investment memory system.

---

## Constraints

- No real trading. No brokerage integration.
- No price prediction. No buy/sell commands.
- Optimizes for decision discipline, learning, and mistake prevention.
- AI responses are always framed as questions and observations — never instructions to trade.
