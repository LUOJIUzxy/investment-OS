# State audit

Everything in this project that persists between runs or is shared between
processes, as of 2026-11-26. Sizes are from that day.

## Findings that need a decision

1. **Tests shared the app's database (fixed).** `vitest` had no `DATABASE_URL`
   of its own, so the suite ran against `prisma/dev.db`, and its `beforeEach`
   hooks delete every row in most tables. Any real conversations or knowledge
   in `dev.db` were wiped by each test run. Tests now build and use
   `prisma/test.db` (`vitest.global-setup.ts`), and `vitest.setup.ts` refuses
   to run against anything else.
2. **`prisma/dev.db` has no backup.** It is gitignored and is the only copy of
   all app data. Nothing exports it on a schedule; `/export` is manual.
3. **API keys are stored in plaintext in the database.** The settings page
   writes them to the `AiConfig` row in `dev.db`. Anyone with the file has the
   keys, and a copy of the file is a copy of the keys.
4. **Two sources of truth for the Anthropic key.** `getAIConfig()` prefers the
   `AiConfig` row over `.env`, but `POST /api/conversations/[id]/messages`
   gates on `process.env.ANTHROPIC_API_KEY` alone. A key saved only through
   settings, or an OpenAI-only setup, is refused with `api_key_required`.
5. **`.codegraph/` is not in `.gitignore`.** It is a 10 MB local index and shows
   up as untracked.
6. **`LONGCAT_API_KEY` is set in `.env` but nothing reads it.**

## Durable state on disk

| What                                                                                                                                                                                                     | Where                                                                                  | Written by                                | Notes                                                                                       |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| All app data (16 tables: actions, reviews, skills, journals, patterns, conversations and messages, insights, principles, knowledge links, embeddings, AI config, profile, tags, assets, decision checks) | `prisma/dev.db`                                                                        | The app                                   | Gitignored. Single copy.                                                                    |
| API keys and selected model                                                                                                                                                                              | `AiConfig` row in `dev.db`; `.env` as fallback                                         | Settings page; you                        | Row wins over `.env`. Plaintext.                                                            |
| Embedding vectors                                                                                                                                                                                        | `NodeEmbedding` table in `dev.db`                                                      | Knowledge writes; `npm run db:embed`      | Derived data. Safe to rebuild with `db:embed`.                                              |
| Embedding model weights                                                                                                                                                                                  | `node_modules/@huggingface/transformers/.cache` (112 MB)                               | First embedding call                      | Lost on `npm ci` or a fresh clone, then downloaded again on first use, which needs network. |
| Test database                                                                                                                                                                                            | `prisma/test.db`                                                                       | `vitest.global-setup.ts`                  | Deleted and rebuilt from the schema at the start of every test run.                         |
| Generated Prisma client                                                                                                                                                                                  | `node_modules/.prisma`                                                                 | `prisma generate` (runs on `npm install`) | Stale after a schema change until regenerated.                                              |
| Build and tool caches                                                                                                                                                                                    | `.next/` (226 MB), `node_modules/.vite`, `node_modules/.cache`, `tsconfig.tsbuildinfo` | Next, Vite, TypeScript                    | Safe to delete. A stale `.next` can serve old route code.                                   |

## Environment variables the code reads

`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `AI_MODEL`, `DATABASE_URL`,
`EMBEDDING_PROVIDER` (`none` disables embeddings; set for tests), `NODE_ENV`,
and `LANGSMITH_TRACING` with `LANGSMITH_API_KEY` (both needed to turn tracing
on; see `lib/ai/tracing.ts`). The LangSmith library itself also reads
`LANGSMITH_PROJECT`, `LANGSMITH_ENDPOINT`, `LANGSMITH_HIDE_INPUTS`,
`LANGSMITH_HIDE_OUTPUTS` and `LANGSMITH_TRACING_BACKGROUND`.

Prisma loads `.env` into the process, so `.env` reaches server code even where
nothing loads it explicitly. Tests override `DATABASE_URL`,
`EMBEDDING_PROVIDER` and `LANGSMITH_TRACING` in `vitest.config.ts`, so a
tracing key in `.env` cannot make a test run send traces.

## State held in a running process

| What               | Where                                          | Lifetime                                                        |
| ------------------ | ---------------------------------------------- | --------------------------------------------------------------- |
| Prisma client      | `globalThis.prisma` (`lib/storage/prisma.ts`)  | One per server process; kept across hot reloads in development. |
| Embedding pipeline | `_pipe` in `lib/ai/embeddings/transformers.ts` | Loaded once per process; first call is slow.                    |

Two processes on the same `dev.db` (the dev server and a script such as
`db:embed` or `db:seed`) share the file with SQLite's locking and nothing else.

## State held outside this machine

| What                        | Where                                          | Lifetime                                                                          |
| --------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------- |
| Prompt cache for coach chat | Anthropic, keyed on the exact request prefix   | 5 minutes from the last request that read or wrote it.                            |
| Automatic prompt cache      | OpenAI, when an OpenAI model is selected       | Provider-controlled.                                                              |
| Requests and responses      | The model provider, under its retention policy | Not controlled here. Every chat turn sends up to 40 messages of the conversation. |
| Traces of model calls (only when tracing is on) | LangSmith, in the project named by `LANGSMITH_PROJECT` | Under LangSmith's retention for the account. Each trace holds the full prompt and reply unless the hide switches are set. |

## Deliberately not persisted

- Distillation proposals. They exist only in the open page (AD-18); a reload
  discards them.
- The coach's tool calls and their results. Only the final reply text is
  stored, including any form card as a trailing `ui` block.
- The per-turn memory note (timeline and retrieved entries). Rebuilt each turn.
- Cached-token counts and tool logs. Written to the server console only.
- Browser storage. The app uses no `localStorage`, `sessionStorage` or cookies;
  the selected conversation and unsent text are lost on reload.

## Development tooling state in the repo folder

| What                                  | Where                                                               | Tracked                                                    |
| ------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------- |
| CodeGraph index                       | `.codegraph/` (10 MB)                                               | No, and not ignored                                        |
| Claude Code local settings and skills | `.claude/`                                                          | Check before committing; `settings.local.json` is per-user |
| Superpowers working files             | `.superpowers/`                                                     | Ignored                                                    |
| BMAD planning and story files         | `_bmad-output/`                                                     | Partly; several graph-view files are untracked             |
| Claude Code's memory for this project | `~/.claude/projects/-Users-phoebez-GitHub-investment-agent/memory/` | Outside the repo                                           |
