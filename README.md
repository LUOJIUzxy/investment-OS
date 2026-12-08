# Investment OS

A personal investment learning system — a second brain for a single investor.

Not a trading tool, portfolio tracker, or chatbot. Investment OS improves decision quality by turning real investment experience into reusable knowledge. It captures actions, reviews, market thinking, extracted skills, and behavioral patterns, becoming a personalized investment memory that prevents repeated mistakes and reinforces disciplined behavior.

Supports A-shares, US equities, and Web3. Suitable for long-term value investing and short-term sentiment trading.

Investment OS is **conversation-first**: the main entrance is **Discuss with Agent** (`/discuss`). You talk freely with a calm investment coach about reflections, mistakes, mental models, and decisions, and the agent **distills** that raw experience into structured, reviewable knowledge — Insights, Principles, Skills, Journal entries, and more — that you accept before it is saved. The form-based flows remain for precise input.

As of **V1.2**, that knowledge is a **graph**: typed links connect conversations, insights, principles, skills, actions, reviews, and mistake patterns. The coach reads the part of the graph that matches what you just said, distillation proposes updates to what you already know instead of only adding more, and edits create new versions instead of overwriting old ones.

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
# Optionally add ANTHROPIC_API_KEY (or OPENAI_API_KEY) to .env to enable AI responses.
# Leave both unset to use the offline rule-based fallback — everything except chat works without a key.

# 3. Create the database
npx prisma db push        # creates prisma/dev.db

# 4. (Optional) Seed sample data
npm run db:seed

# 5. Run the development server
npm run dev
# Open http://localhost:3000
```

If you already have data from an earlier version, two idempotent backfills bring it up to date:

```bash
npm run db:embed                  # embed existing knowledge for vector retrieval
npm run db:backfill-graph-links   # add REVIEW → ACTION links for existing reviews
```

**Run tests:**

```bash
npm test                # app + labs
npx vitest run labs     # labs only
```

All tests run offline; none calls a real model.

### Offline vs. AI mode

The provider is chosen from the **selected model** and whether a key for it is present:

| Condition                                | Behavior                                                                                           |
| ---------------------------------------- | -------------------------------------------------------------------------------------------------- |
| No key for the selected model's provider | Rule-based FallbackProvider — fully deterministic, no network. Chat in `/discuss` is disabled.     |
| Anthropic model selected, Anthropic key  | AnthropicProvider with Zod-validated JSON responses; falls back to rule-based on any parse failure |
| OpenAI model selected, OpenAI key        | OpenAIProvider, same interface and the same fallback                                               |

The model and both keys can be set on the **Settings** page or in `.env`. Settings win over `.env`. The default model is `claude-opus-4-8`; the list of selectable models is `MODEL_CATALOG` in `lib/ai/config.ts`.

> Keys entered in Settings are stored unencrypted in the local SQLite database (`AiConfig`), and `GET /api/ai-config` returns them. Fine for a single-user app on your own machine; do not expose the dev server to a network you do not trust.

### Environment variables

| Variable                                 | Purpose                                                                                  |
| ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| `DATABASE_URL`                           | SQLite file. `file:./dev.db` by default.                                                 |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`    | Provider keys. Optional.                                                                 |
| `AI_MODEL`                               | Model id when none is chosen in Settings.                                                |
| `EMBEDDING_PROVIDER`                     | Set to `none` to turn embeddings off. Retrieval then uses keywords and graph links only. |
| `LANGSMITH_TRACING`, `LANGSMITH_API_KEY` | Opt-in tracing; see below.                                                               |

`.env.example` lists the Anthropic, database, and LangSmith variables. `OPENAI_API_KEY`, `AI_MODEL`, and `EMBEDDING_PROVIDER` are read by the code but not listed there yet.

### Embeddings

Knowledge is embedded locally with `all-MiniLM-L6-v2` (384 dimensions) through `@huggingface/transformers`. No text is sent anywhere, but the model weights are downloaded from Hugging Face the first time an embedding is computed and cached after that. If embedding fails, the write still succeeds and retrieval falls back to keywords.

### Tracing (optional)

Setting `LANGSMITH_TRACING=true` together with `LANGSMITH_API_KEY` sends a trace of every model call to LangSmith. It is off by default. **When it is on, full prompts and replies leave your machine**: your conversations with the coach, the knowledge shown to it, and past-conversation search results. `LANGSMITH_HIDE_INPUTS` / `LANGSMITH_HIDE_OUTPUTS` blank the text and keep timings and token counts. See `.env.example` for choosing a project or an agent as the destination (set one, never both).

---

## Data Model

| Entity                  | Description                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Asset**               | A tradeable instrument (name, optional ticker, market). Deduplicated by ticker + market.                                                                                                                                                                                                                                                                                                 |
| **Tag**                 | A freeform label. Many-to-many with actions and skills.                                                                                                                                                                                                                                                                                                                                  |
| **InvestmentAction**    | A recorded investment move: asset, market, action type, strategy, entry details, emotional state, confidence, position size, stop-loss, expected outcome, notes.                                                                                                                                                                                                                         |
| **InvestmentReview**    | A post-mortem on an action: actual outcome, thesis correctness, what went right/wrong, behavioral mistakes, lesson, score (1–10). One-to-one with action.                                                                                                                                                                                                                                |
| **InvestmentSkill**     | A reusable rule or pattern extracted from experience: name, market, strategy, trigger conditions, execution rule, risk warning, invalidation condition. Versioned — editing creates a new row with an incremented version and a `previousVersionId` pointer, preserving history.                                                                                                         |
| **DecisionCheck**       | A pre-trade rationality check: proposed inputs, traffic-light result (GREEN/YELLOW/RED), rationality score (1–10), risk flags, missing assumptions, suggested questions, recommendation from a fixed set.                                                                                                                                                                                |
| **InvestmentJournal**   | A dated journal entry: market view, macro/sector thoughts, mistakes and lessons this week, new ideas. Supports AI-generated summaries via `summarizeJournal`.                                                                                                                                                                                                                            |
| **MistakePattern**      | A named behavioral pattern (e.g. FOMO chasing, ignoring stop-loss) with occurrence count, cumulative impact, and severity. Detected automatically by the rule engine after each review; AI can also suggest novel patterns.                                                                                                                                                              |
| **Conversation**        | _(V1.1)_ A persisted Discuss thread (auto-titled from the first message). Holds **no** forward links to knowledge — knowledge objects own the backlink, so deleting a conversation never deletes distilled knowledge.                                                                                                                                                                    |
| **ConversationMessage** | _(V1.1)_ A message in a thread (USER / ASSISTANT / SYSTEM), ordered by creation time.                                                                                                                                                                                                                                                                                                    |
| **InvestmentInsight**   | _(V1.1)_ A distilled mental model / belief / cognitive upgrade — more abstract than a Skill. Has a `source` (CONVERSATION / TRADE_REVIEW / JOURNAL / READING / MARKET_OBSERVATION / MANUAL) and a `status` (DRAFT → GROWING → CONFIRMED → DEPRECATED), a 0–100 `confidenceScore` with a reason, and tags. Versioned like Skills _(V1.2)_.                                                |
| **InvestmentPrinciple** | _(V1.2)_ A durable rule you invest by, one level above Insights. Same status lifecycle, confidence score, and versioning as an Insight; no `source`.                                                                                                                                                                                                                                     |
| **KnowledgeLink**       | _(V1.2)_ A typed, directed edge between any two objects (for example `INSIGHT SUPPORTS PRINCIPLE`, `ACTION VIOLATES SKILL`, `CONVERSATION PRODUCED INSIGHT`), with an optional reason and confidence. Semantic relations are checked against an allow-list (`LEGAL_EDGES` in `lib/types.ts`); `RELATED_TO` is the free-form catch-all. Replaces the old per-entity `related*Ids` arrays. |
| **NodeEmbedding**       | _(V1.2)_ The embedding vector for one knowledge object, with a content hash so unchanged text is not re-embedded. Removed when the object is superseded or deprecated.                                                                                                                                                                                                                   |
| **AiConfig**            | Singleton: selected model and optional provider keys set from the Settings page.                                                                                                                                                                                                                                                                                                         |
| **UserProfile**         | Singleton profile: display name, methodology notes, risk tolerance. A personal knowledge store — not yet fed into the AI prompt.                                                                                                                                                                                                                                                         |

---

## Core Workflows

### Discuss with Agent (`/discuss`) — the main entrance _(V1.1)_

Talk freely with the investment coach about reflections, mistakes, mental models, market observations, or a decision you're weighing. Conversations are thread-based and saved locally; start new ones or reopen past ones from the sidebar. The agent responds as a calm, rational, risk-aware coach — never buy/sell advice, never price predictions.

**Chat requires an API key for the selected model** (a clear in-UI notice appears and sending is disabled without one); the rest of the page — history and distillation — keeps working offline.

What the coach sees on each turn _(V1.2)_:

- **Your own knowledge.** The principles, insights, skills, and mistake patterns that best match your latest message, found by keyword and embedding similarity and then widened along knowledge links, plus a short timeline of your other recent conversations.
- **A bounded history.** At most the 40 most recent messages are sent. When a conversation outgrows that, the oldest 20 are dropped in one step, not one per turn, so the provider's prompt cache keeps matching. The stored conversation is never trimmed.
- **Two tools.** `search_past_conversations` searches the stored messages of every conversation, including the pruned part of this one. `present_form` shows an editable **Skill card** under the reply when you state a concrete rule, so you can save it without leaving the chat. A reply may use at most three rounds of tools.

### Knowledge Distillation _(V1.1, extended in V1.2)_

On a conversation, click **Distill Knowledge**. The agent analyzes the thread (the 40 most recent messages; truncation is shown, never silent) alongside the related knowledge you already have, and returns **candidates grouped by type** — Insights, Skills, Journal entries, Mistake patterns, Action/Review candidates, suggested links, and **updates to existing knowledge**. Nothing is auto-saved: you **accept, edit, or discard** each candidate.

- **Updates** are one of APPEND, REVISE, CONFIRM, or DEPRECATE against an existing Insight, Principle, Skill, or Mistake pattern. Applying one records which conversation caused it as a link (`CONVERSATION UPDATES …`).
- **Evidence is checked.** Every proposed Insight and update carries a quote from you that supports it. The app looks that quote up in the stored conversation; a proposal whose quote is not there cannot be saved. The check runs when proposals are shown and again in the write routes.
- Accepted Insights get a `CONVERSATION PRODUCED INSIGHT` link back to the source conversation. Deleting a conversation never deletes the knowledge distilled from it.
- Action/Review candidates open the existing forms pre-filled.

Distillation has a deterministic offline fallback (conservative heuristic extraction), so it works with no API key.

### Insights (`/insights`) and Principles (`/principles`)

Browse, filter (status / source / tag), create, edit, and delete insights. Principles have a list and a detail page where you revise them; new principles come from distillation or `POST /api/principles`, since there is no create form yet. Each has a status you advance over time (DRAFT → GROWING → CONFIRMED → DEPRECATED). The cockpit surfaces **Latest Insights** so knowledge growth is visible.

Editing the content of an Insight or Principle **creates a new version**; the previous one is kept and shown in a version-history chain, and its links are carried forward. Status and other metadata change in place. Superseded versions are left out of lists, search, retrieval, and the dashboard.

### Related knowledge _(V1.2)_

Insight, Principle, Skill, and Pattern pages show a **Related knowledge** panel: the object's direct links, drawn as a small graph. Insight, Principle, and Skill pages also list **suggested links** to objects with similar embeddings, each of which you can accept with one click.

A full-page graph view is in progress. The query layer exists (`lib/graph/`: neighbourhood traversal and three view configurations — knowledge, behavior, project); its API routes and canvas are not built yet.

### Record Action (`/actions/new`)

Capture an investment move before or immediately after it happens. Fill in asset, market, strategy, entry price, position size, stop-loss, expected outcome, emotional state, and confidence. The AI layer suggests follow-up questions for any missing fields and confirms what you recorded.

### Review Action (`/actions/[id]` → `/reviews/[actionId]`)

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

Past checks are listed at `/decision-check/history`.

### Dashboard (`/`)

The Investment Cockpit leads with **Discuss with Agent** as the primary call-to-action and shows: today's behavioral focus (top recent mistake pattern), **Latest Insights** _(V1.1)_, pending reviews, strategy performance (thesis accuracy, avg score, avg confidence by strategy type), recent skills, and quick-action buttons (Discuss first).

### Search (`/search`)

Full-text keyword search plus structured filters: market, strategy type, tags, review score range, min confidence, thesis correctness, and entity type (actions / skills). This page is keyword-scored; embeddings currently feed the coach's memory, distillation context, and link suggestions, not `/search`.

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

Set your display name, risk tolerance, and methodology notes (your personal rulebook). These are a personal knowledge store — methodology notes are not yet fed into the AI prompt.

The same page selects the **AI model** and stores optional Anthropic and OpenAI keys (see [Offline vs. AI mode](#offline-vs-ai-mode)).

---

## Architecture

```
Next.js 15 App Router (TypeScript)
  ↓ RSC + route handlers
Prisma ORM → SQLite (prisma/dev.db)
  ↓
lib/ai/          AIProvider abstraction
  ├── AnthropicProvider  (Zod-validated JSON)
  ├── OpenAIProvider     (same interface)
  ├── FallbackProvider   (deterministic rule-based, no network)
  ├── chat.ts            Discuss chat loop: memory note, history window, tool rounds
  ├── chatTools.ts       search_past_conversations
  ├── verifyProposal.ts  Evidence check for distilled proposals
  ├── embeddings/        Local all-MiniLM-L6-v2, or a null provider
  └── tracing.ts         Opt-in LangSmith tracing
lib/memory.ts    Retrieval for the coach: keyword + vector seeds, then graph expansion
lib/knowledgeGraph.ts   KnowledgeLink traversal (depth- and node-capped BFS)
lib/graph/       Graph-view query layer (types, hydration, neighbourhood, view configs)
lib/embeddings/  Suggested links by cosine similarity
lib/search/      Keyword + filter search
lib/storage/     Repository functions per entity, versioning, links, embeddings
lib/export/      markdown.ts — single-doc + Obsidian vault zip (jszip)
lib/patterns/    Rule registry (6 built-in rules), recompute hook, AI suggestions
lib/prompts/     Prompt templates (record, review, extractSkill, decisionCheck, journal,
                 patterns, discuss, distill)
app/api/         REST route handlers (actions, reviews, skills, decision-checks, search, profile,
                 journal, patterns, export, conversations, distill, insights, principles,
                 knowledge-links, knowledge-updates, link-suggestions, ai-config)
```

The provider is resolved per request by `getProvider()` in `lib/ai/index.ts` from the selected model and the keys available. All AI methods (`completeRecord`, `reviewAction`, `extractSkill`, `decisionCheck`, `summarizeJournal`, `suggestPatterns`, `distillConversation`) are implemented by every provider under the same interface, so everything except chat works offline.

---

## Project Structure

```
app/
  page.tsx                  Cockpit dashboard
  actions/                  List, new, detail
  reviews/[id]/             Review form (linked from action)
  skills/                   List, new, detail (with version history)
  discuss/                  Chat with the coach, distill panel, form cards
  insights/                 List, new, detail (with version history)
  principles/               List, detail (with version history)
  decision-check/           Pre-trade rationality check form + report, history
  journal/                  Journal list + new entry + detail (with AI summarize)
  patterns/                 Mistake pattern list + detail + recompute
  export/                   Export page (vault zip + per-type single-doc links)
  search/                   Search UI
  settings/                 UserProfile + AI model and keys
  components/               Shared UI (Card, Field, TrafficLight, Nav,
                            KnowledgeNeighborhood, SuggestedLinksPanel)
  api/                      REST handlers
lib/
  ai/                       Providers, chat loop, tools, embeddings, tracing (see Architecture)
  storage/                  prisma.ts + one repository per entity, plus versioning,
                            knowledgeLinks, knowledgeUpdates, nodeEmbeddings
  graph/                    Graph-view query layer
  search/                   index.ts (keyword/filter search)
  export/                   markdown.ts (single-doc + Obsidian vault zip)
  patterns/                 rules.ts (rule registry + recompute hook)
  prompts/                  Prompt builders
  ui/formCard.ts            Registry of forms the coach may present
  memory.ts                 Retrieval of relevant knowledge for the coach
  knowledgeGraph.ts         Link traversal
  types.ts                  Shared enums, Zod schemas, DTOs, LEGAL_EDGES
  dashboard.ts              Dashboard data aggregation
  client.ts                 Browser-side fetch helpers
prisma/
  schema.prisma             Full schema
  seed.ts                   Optional sample data
scripts/
  embed-backfill.ts         npm run db:embed
  backfill-graph-links.ts   npm run db:backfill-graph-links
labs/                       Agent-engineering exercises, not wired into the app (see Labs)
docs/                       Design spec and per-phase implementation plans
tests/
  storage/                  Repository CRUD tests
  ai/                       Provider, chat, tools, tracing tests
  memory/, graph/           Retrieval and traversal tests
  search/                   Keyword/filter scoring tests
  api/                      Route tests
  ui/                       React component tests (Testing Library)
```

---

## Labs

[`labs/`](labs/README.md) holds eighteen small, self-contained exercises in agent engineering — pause and resume, durable loops, compensating undo, guarded tools, pre-tool hooks, a meta MCP server, script mode, a review committee, topic segmentation of conversations, and others — plus reading notes. None is wired into the app. Their tests run offline against a scripted stand-in model, so they show that each mechanism works, not how a real model behaves inside it. The labs README lists what each one shows, what it does not do, and the measurements taken.

---

## Roadmap

### V1 ✓ (complete)

Record Action, Review Action, Extract Skill with versioning, Decision Check with traffic-light, Cockpit Dashboard, Search with RAG-ready interface, Settings/UserProfile. Offline fallback provider. ~103 tests.

### V1.5 ✓ (complete)

Investment Journal (market/macro notes, weekly lessons, AI-generated summary), Mistake Pattern Engine (six built-in rules: FOMO chasing, averaging down on losers, ignoring stop-loss, overconfidence, revenge trading, momentum chasing; auto-detection after each review; AI-suggested novel patterns; cockpit Today's Focus + Top Mistakes wired to live data), Markdown/Obsidian export (single-document per type + full vault `.zip` via `jszip`), Export UI at `/export`. ~182 tests.

### V1.1 ✓ (complete) — conversation-first

**Discuss with Agent** (`/discuss`): thread-based, persisted chat with the coach (chat requires `ANTHROPIC_API_KEY`). **Knowledge Distillation**: `distillConversation` turns a thread into reviewable candidates (Insights / Skills / Journals / Mistake patterns / Actions / Reviews) you accept, edit, or discard — accepted Insights record a conversation backlink (`relatedConversationIds`; other content types are saved without one in V1.1); Action/Review candidates open pre-filled forms; deterministic offline fallback. New **InvestmentInsight** entity + `/insights` views. Cockpit reprioritized around Discuss + Latest Insights. ~238 tests.

### V1.2 ✓ (complete) — knowledge graph

**InvestmentPrinciple** entity + `/principles`. **KnowledgeLink** typed edges with an allow-list, replacing the per-entity relation arrays. **Continuous updating**: distillation proposes APPEND / REVISE / CONFIRM / DEPRECATE against existing knowledge, applied with a provenance link. **Graph-based retrieval** for the coach and for distillation context. **Entity versioning** for Insights and Principles (Skills already had it). **Hybrid retrieval**: local embeddings seed the graph expansion alongside keywords; suggested links by similarity. Related-knowledge panels on detail pages. 0–100 confidence scores with reasons.

### Since V1.2

OpenAI provider and model selection in Settings. Coach tools (`search_past_conversations`, `present_form`), batch-pruned history laid out for prompt caching, and evidence-gated knowledge writes. Opt-in LangSmith tracing. Agent-engineering labs. 817 tests (540 app, 277 labs).

### In progress

Full-page graph view: three views (knowledge, behavior, project) over the same links. Legal edges, write-time links, shared types, and neighbourhood queries are in; API routes, canvas, and navigation are not.

### V1.3

Cross-object search over conversations and insights in `/search`. Richer mistake-pattern extraction from chat, skill evolution from conversation, weekly reflection generation.

### V2

Semantic search in `/search` and embedding-backed context for Decision Check (both are keyword-based today). Methodology notes in the AI prompt.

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
