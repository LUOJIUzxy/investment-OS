# Investment OS — V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a working Next.js + SQLite personal "Investment OS" with the four core flows (Record, Review, Extract Skill, Decision Check), a cockpit dashboard, filtered search, and settings — on an AI abstraction that runs fully offline via a rule-based fallback.

**Architecture:** Next.js App Router (TypeScript) full-stack. Prisma/SQLite persistence behind thin repositories. An `AIProvider` interface with `AnthropicProvider` (Claude `claude-opus-4-8`, strict-JSON+Zod) and a deterministic `FallbackProvider`; `getProvider()` selects by `ANTHROPIC_API_KEY`. Search and pattern-detection live behind stable interfaces so RAG and the V1.5 pattern engine drop in additively. The full v2 schema (including Journal + MistakePattern tables) is created in V1 so V1.5 is purely additive.

**Tech Stack:** Next.js 15 (App Router), React 19, TypeScript, Prisma 6 + SQLite, Zod, Vitest + @testing-library, `@anthropic-ai/sdk`.

## Global Constraints

- AI model id (Anthropic path): `claude-opus-4-8`. Read the `claude-api` skill before writing any Anthropic call.
- Never emit direct buy/sell advice, price predictions, or financial recommendations in any prompt, fallback string, or UI copy. Recommendations come only from the fixed `Recommendation` enum.
- App MUST be fully functional with **no** `ANTHROPIC_API_KEY` set (FallbackProvider).
- Persistence: Prisma over SQLite at `prisma/dev.db`. No external DB.
- All money/price fields optional (the user may record observations without prices).
- Enums stored as strings. Report-output arrays stored as JSON strings; queried relations use join tables.
- Tests run with `npm test` (Vitest). Every non-UI task is TDD: failing test first.
- Commit after every task with a `feat:`/`test:`/`chore:` message.

---

### Task 1: Project scaffold

**Files:**

- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `vitest.config.ts`, `vitest.setup.ts`, `.env.example`, `app/layout.tsx`, `app/globals.css`, `app/page.tsx` (placeholder), `lib/types.ts` (placeholder export `{}`)
- Modify: `.gitignore` (already present)

**Interfaces:**

- Produces: a runnable Next.js app (`npm run dev`) and a green test runner (`npm test`).

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "investment-os",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "test": "vitest run",
    "test:watch": "vitest",
    "db:push": "prisma db push",
    "db:seed": "tsx prisma/seed.ts",
    "postinstall": "prisma generate"
  },
  "dependencies": {
    "@anthropic-ai/sdk": "^0.40.0",
    "@prisma/client": "^6.3.0",
    "next": "^15.1.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "zod": "^3.24.0"
  },
  "devDependencies": {
    "@testing-library/react": "^16.1.0",
    "@testing-library/jest-dom": "^6.6.0",
    "@types/node": "^22.10.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.0",
    "jsdom": "^25.0.0",
    "prisma": "^6.3.0",
    "tsx": "^4.19.0",
    "typescript": "^5.7.0",
    "vitest": "^2.1.0"
  }
}
```

- [ ] **Step 2: Create `tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "ES2022"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "preserve",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "paths": { "@/*": ["./*"] }
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Create config files**

`next.config.ts`:

```ts
import type { NextConfig } from "next";
const nextConfig: NextConfig = {};
export default nextConfig;
```

`vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    globals: true,
  },
  resolve: { alias: { "@": path.resolve(__dirname, ".") } },
});
```

`vitest.setup.ts`:

```ts
import "@testing-library/jest-dom/vitest";
```

`.env.example`:

```
# Leave ANTHROPIC_API_KEY unset to use the offline rule-based fallback.
ANTHROPIC_API_KEY=
DATABASE_URL="file:./dev.db"
```

- [ ] **Step 4: Create minimal app shell**

`app/globals.css`: minimal reset + neutral calm palette CSS variables (`--bg:#0f1115; --panel:#171a21; --text:#e6e8ec; --muted:#9aa3b2; --green:#3fb950; --yellow:#d29922; --red:#f85149; --accent:#4493f8`). Body uses system font stack.

`app/layout.tsx`:

```tsx
import "./globals.css";
export const metadata = {
  title: "Investment OS",
  description: "Personal investment second brain",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
```

`app/page.tsx`: `export default function Home(){ return <main>Investment OS</main>; }`

`lib/types.ts`: `export {};`

- [ ] **Step 5: Smoke test**

`tests/smoke.test.ts`:

```ts
import { describe, it, expect } from "vitest";
describe("scaffold", () => {
  it("runs", () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 6: Install + run**

Run: `npm install && npm test`
Expected: install succeeds; 1 test passes.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "chore: scaffold Next.js + Prisma + Vitest project"
```

---

### Task 2: Database schema & Prisma client

**Files:**

- Create: `prisma/schema.prisma`, `lib/storage/prisma.ts`, `prisma/seed.ts`
- Test: `tests/storage/prisma.test.ts`

**Interfaces:**

- Produces: generated Prisma client; `prisma` singleton from `lib/storage/prisma.ts`. Models: `Asset, Tag, InvestmentAction, InvestmentReview, InvestmentSkill, DecisionCheck, InvestmentJournal, MistakePattern, UserProfile`.

- [ ] **Step 1: Write `prisma/schema.prisma`** (full v2 schema; Journal/MistakePattern included now for additive V1.5)

```prisma
generator client { provider = "prisma-client-js" }
datasource db { provider = "sqlite"; url = env("DATABASE_URL") }

model Asset {
  id        String  @id @default(cuid())
  name      String
  ticker    String?
  market    String
  createdAt DateTime @default(now())
  actions   InvestmentAction[]
  @@unique([ticker, market])
}

model Tag {
  id       String @id @default(cuid())
  name     String @unique
  actions  InvestmentAction[] @relation("ActionTags")
  skills   InvestmentSkill[]  @relation("SkillTags")
  journals InvestmentJournal[] @relation("JournalTags")
}

model InvestmentAction {
  id             String  @id @default(cuid())
  asset          Asset   @relation(fields: [assetId], references: [id])
  assetId        String
  market         String
  actionType     String
  strategyType   String
  time           DateTime
  positionSize   String?
  entryPrice     Float?
  targetPrice    Float?
  reason         String?
  marketContext  String?
  emotionalState String?
  expectedOutcome String?
  stopLoss       String?
  takeProfit     String?
  confidence     Int?
  notes          String?
  tags           Tag[]   @relation("ActionTags")
  review         InvestmentReview?
  patterns       MistakePattern[] @relation("ActionPatterns")
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt
}

model InvestmentReview {
  id                String @id @default(cuid())
  action            InvestmentAction @relation(fields: [actionId], references: [id])
  actionId          String @unique
  actualOutcome     String?
  priceMovement     String?
  thesisCorrect     Boolean?
  whatWentRight     String?
  whatWentWrong     String?
  behavioralMistakes String?
  externalFactors   String?
  couldBeBetter     String?
  lesson            String?
  score             Int?
  shouldBecomeSkill Boolean @default(false)
  createdAt         DateTime @default(now())
}

model InvestmentSkill {
  id                   String @id @default(cuid())
  name                 String
  market               String
  strategyType         String
  scenario             String?
  triggerConditions    String?
  positiveExample      String?
  negativeExample      String?
  executionRule        String?
  riskWarning          String?
  invalidationCondition String?
  relatedCaseIds       String  @default("[]")
  confidence           Int?
  version              Int     @default(1)
  previousVersionId    String?
  previousVersion      InvestmentSkill?  @relation("SkillVersions", fields: [previousVersionId], references: [id])
  nextVersions         InvestmentSkill[] @relation("SkillVersions")
  evolutionNotes       String?
  tags                 Tag[]   @relation("SkillTags")
  createdAt            DateTime @default(now())
  updatedAt            DateTime @updatedAt
}

model DecisionCheck {
  id                String @id @default(cuid())
  rawInput          String
  market            String
  strategyType      String
  summary           String
  similarCaseIds    String @default("[]")
  relevantSkillIds  String @default("[]")
  matchedPatternIds String @default("[]")
  riskFlags         String @default("[]")
  missingAssumptions String @default("[]")
  suggestedQuestions String @default("[]")
  rationalityScore  Int
  classification    String
  trafficLight      String
  recommendation    String
  createdAt         DateTime @default(now())
}

model InvestmentJournal {
  id              String @id @default(cuid())
  title           String
  date            DateTime
  marketView      String?
  macroThoughts   String?
  sectorThoughts  String?
  mistakesThisWeek String?
  lessonsThisWeek String?
  newIdeas        String?
  tags            Tag[] @relation("JournalTags")
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
}

model MistakePattern {
  id              String @id @default(cuid())
  key             String @unique
  name            String
  description     String?
  severity        String @default("LOW")
  occurrenceCount Int    @default(0)
  cumulativeImpact Float @default(0)
  lastSeen        DateTime?
  relatedActions  InvestmentAction[] @relation("ActionPatterns")
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
}

model UserProfile {
  id              String @id @default("singleton")
  displayName     String?
  methodologyNotes String?
  riskTolerance   String?
  updatedAt       DateTime @updatedAt
}
```

- [ ] **Step 2: Create `lib/storage/prisma.ts`**

```ts
import { PrismaClient } from "@prisma/client";
const g = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = g.prisma ?? new PrismaClient();
if (process.env.NODE_ENV !== "production") g.prisma = prisma;
```

- [ ] **Step 3: Generate client + push schema**

Run: `npx prisma generate && npx prisma db push`
Expected: client generated; `prisma/dev.db` created.

- [ ] **Step 4: Write connectivity test** `tests/storage/prisma.test.ts`

```ts
import { describe, it, expect, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
describe("prisma", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });
  it("connects and counts assets", async () => {
    const n = await prisma.asset.count();
    expect(typeof n).toBe("number");
  });
});
```

- [ ] **Step 5: Run test**

Run: `npm test -- tests/storage/prisma.test.ts`
Expected: PASS.

- [ ] **Step 6: Seed script** `prisma/seed.ts` — insert one demo Asset + Action so the dashboard isn't empty on first run (idempotent: skip if any action exists). Keep minimal.

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: add full v2 Prisma schema, client, and seed"
```

---

### Task 3: Shared types & enums

**Files:**

- Modify: `lib/types.ts`
- Test: `tests/types.test.ts`

**Interfaces:**

- Produces: string-literal union enums + Zod schemas + DTO types used everywhere. Names: `MARKETS, ACTION_TYPES, STRATEGY_TYPES, CLASSIFICATIONS, RECOMMENDATIONS, TRAFFIC_LIGHTS, SEVERITIES`; types `Market, ActionType, StrategyType, Classification, Recommendation, TrafficLight, Severity`; `ActionInput` Zod schema + `ActionInputT`; `ReviewInput`; `SkillDraft`; `DecisionInput`; `DecisionReport`.

- [ ] **Step 1: Write test** `tests/types.test.ts`

```ts
import { describe, it, expect } from "vitest";
import { ActionInput, MARKETS, RECOMMENDATIONS } from "@/lib/types";
describe("types", () => {
  it("validates a minimal action", () => {
    const r = ActionInput.safeParse({
      assetName: "BTC",
      market: "WEB3",
      actionType: "BUY",
      strategyType: "SHORT_TERM_SENTIMENT",
      time: "2026-06-24T00:00:00.000Z",
    });
    expect(r.success).toBe(true);
  });
  it("rejects bad market", () => {
    const r = ActionInput.safeParse({
      assetName: "X",
      market: "FX",
      actionType: "BUY",
      strategyType: "OTHER",
      time: "2026-06-24T00:00:00.000Z",
    });
    expect(r.success).toBe(false);
  });
  it("exposes enum arrays", () => {
    expect(MARKETS).toContain("A_SHARES");
    expect(RECOMMENDATIONS).toContain("WAIT");
  });
});
```

- [ ] **Step 2: Run test → FAIL** (`Cannot find module`/exports). Run: `npm test -- tests/types.test.ts`.

- [ ] **Step 3: Implement `lib/types.ts`**

```ts
import { z } from "zod";

export const MARKETS = ["A_SHARES", "US_STOCKS", "WEB3", "OTHER"] as const;
export const ACTION_TYPES = [
  "BUY",
  "SELL",
  "HOLD",
  "WATCH",
  "REBALANCE",
  "OTHER",
] as const;
export const STRATEGY_TYPES = [
  "LONG_TERM_VALUE",
  "SHORT_TERM_SENTIMENT",
  "EVENT_DRIVEN",
  "PORTFOLIO_ALLOCATION",
  "OTHER",
] as const;
export const CLASSIFICATIONS = ["PLANNED", "EMOTIONAL", "UNCLEAR"] as const;
export const RECOMMENDATIONS = [
  "PROCEED_WITH_PLAN",
  "REDUCE_POSITION",
  "WAIT",
  "CLARIFY_THESIS",
  "AVOID_IMPULSIVE_ACTION",
] as const;
export const TRAFFIC_LIGHTS = ["GREEN", "YELLOW", "RED"] as const;
export const SEVERITIES = ["LOW", "MEDIUM", "HIGH"] as const;

export type Market = (typeof MARKETS)[number];
export type ActionType = (typeof ACTION_TYPES)[number];
export type StrategyType = (typeof STRATEGY_TYPES)[number];
export type Classification = (typeof CLASSIFICATIONS)[number];
export type Recommendation = (typeof RECOMMENDATIONS)[number];
export type TrafficLight = (typeof TRAFFIC_LIGHTS)[number];
export type Severity = (typeof SEVERITIES)[number];

export const ActionInput = z.object({
  assetName: z.string().min(1),
  ticker: z.string().optional(),
  market: z.enum(MARKETS),
  actionType: z.enum(ACTION_TYPES),
  strategyType: z.enum(STRATEGY_TYPES),
  time: z.string().datetime(),
  positionSize: z.string().optional(),
  entryPrice: z.number().optional(),
  targetPrice: z.number().optional(),
  reason: z.string().optional(),
  marketContext: z.string().optional(),
  emotionalState: z.string().optional(),
  expectedOutcome: z.string().optional(),
  stopLoss: z.string().optional(),
  takeProfit: z.string().optional(),
  confidence: z.number().int().min(1).max(5).optional(),
  notes: z.string().optional(),
  tags: z.array(z.string()).optional(),
});
export type ActionInputT = z.infer<typeof ActionInput>;

export const ReviewInput = z.object({
  actionId: z.string(),
  actualOutcome: z.string().optional(),
  priceMovement: z.string().optional(),
  thesisCorrect: z.boolean().optional(),
  whatWentRight: z.string().optional(),
  whatWentWrong: z.string().optional(),
  behavioralMistakes: z.string().optional(),
  externalFactors: z.string().optional(),
  couldBeBetter: z.string().optional(),
  lesson: z.string().optional(),
  score: z.number().int().min(1).max(10).optional(),
  shouldBecomeSkill: z.boolean().optional(),
});
export type ReviewInputT = z.infer<typeof ReviewInput>;

export const SkillDraft = z.object({
  name: z.string(),
  market: z.enum(MARKETS),
  strategyType: z.enum(STRATEGY_TYPES),
  scenario: z.string().optional(),
  triggerConditions: z.string().optional(),
  positiveExample: z.string().optional(),
  negativeExample: z.string().optional(),
  executionRule: z.string().optional(),
  riskWarning: z.string().optional(),
  invalidationCondition: z.string().optional(),
  relatedCaseIds: z.array(z.string()).default([]),
  confidence: z.number().int().min(1).max(5).optional(),
});
export type SkillDraftT = z.infer<typeof SkillDraft>;

export const DecisionInput = z.object({
  assetName: z.string().optional(),
  market: z.enum(MARKETS),
  strategyType: z.enum(STRATEGY_TYPES),
  positionSize: z.string().optional(),
  thesis: z.string().optional(),
  stopLoss: z.string().optional(),
  invalidation: z.string().optional(),
  exitPlan: z.string().optional(),
  emotionalState: z.string().optional(),
  rawInput: z.string().optional(),
});
export type DecisionInputT = z.infer<typeof DecisionInput>;

export interface DecisionReport {
  summary: string;
  similarCaseIds: string[];
  relevantSkillIds: string[];
  matchedPatternIds: string[];
  riskFlags: string[];
  missingAssumptions: string[];
  suggestedQuestions: string[];
  rationalityScore: number; // 1..10
  classification: Classification;
  trafficLight: TrafficLight;
  recommendation: Recommendation;
}
```

- [ ] **Step 4: Run test → PASS.** Run: `npm test -- tests/types.test.ts`.

- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: shared enums, Zod input schemas, and DTO types"`

---

### Task 4: Repositories (storage layer)

**Files:**

- Create: `lib/storage/json.ts`, `lib/storage/actions.ts`, `lib/storage/reviews.ts`, `lib/storage/skills.ts`, `lib/storage/decisionChecks.ts`, `lib/storage/profile.ts`
- Test: `tests/storage/repositories.test.ts`

**Interfaces:**

- Consumes: `prisma` (Task 2), types (Task 3).
- Produces:
  - `json.ts`: `parseIds(s: string): string[]`, `stringifyIds(a: string[]): string`.
  - `actions.ts`: `createAction(input: ActionInputT)`, `getAction(id)`, `listActions(filter?)`, `updateAction(id, partial)`. `createAction` upserts Asset (by ticker+market, else by name+market) and connects/creates Tags.
  - `reviews.ts`: `upsertReview(input: ReviewInputT)`, `getReviewByAction(actionId)`.
  - `skills.ts`: `createSkill(draft: SkillDraftT & {evolutionNotes?})`, `getSkill(id)`, `listSkills()`, `reviseSkill(id, draft)` → creates a new row `version+1`, `previousVersionId=id`. `relatedCaseIds` serialized via json.ts.
  - `decisionChecks.ts`: `createDecisionCheck(input: DecisionInputT, report: DecisionReport)`, `listDecisionChecks()`, `getDecisionCheck(id)`.
  - `profile.ts`: `getProfile()` (creates singleton if absent), `updateProfile(partial)`.

- [ ] **Step 1: Write tests** `tests/storage/repositories.test.ts`

```ts
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createAction, listActions, getAction } from "@/lib/storage/actions";
import { upsertReview } from "@/lib/storage/reviews";
import { createSkill, reviseSkill, getSkill } from "@/lib/storage/skills";
import { parseIds, stringifyIds } from "@/lib/storage/json";

beforeEach(async () => {
  await prisma.investmentReview.deleteMany();
  await prisma.decisionCheck.deleteMany();
  await prisma.investmentAction.deleteMany();
  await prisma.investmentSkill.deleteMany();
  await prisma.asset.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

it("round-trips id arrays", () => {
  expect(parseIds(stringifyIds(["a", "b"]))).toEqual(["a", "b"]);
  expect(parseIds("not-json")).toEqual([]);
});

it("creates an action with asset + tags", async () => {
  const a = await createAction({
    assetName: "NVDA",
    ticker: "NVDA",
    market: "US_STOCKS",
    actionType: "BUY",
    strategyType: "LONG_TERM_VALUE",
    time: new Date().toISOString(),
    tags: ["ai", "semis"],
  } as any);
  const got = await getAction(a.id);
  expect(got?.asset.ticker).toBe("NVDA");
  expect(got?.tags.map((t: any) => t.name).sort()).toEqual(["ai", "semis"]);
});

it("dedupes asset by ticker+market", async () => {
  await createAction({
    assetName: "Nvidia",
    ticker: "NVDA",
    market: "US_STOCKS",
    actionType: "BUY",
    strategyType: "LONG_TERM_VALUE",
    time: new Date().toISOString(),
  } as any);
  await createAction({
    assetName: "NVDA",
    ticker: "NVDA",
    market: "US_STOCKS",
    actionType: "SELL",
    strategyType: "LONG_TERM_VALUE",
    time: new Date().toISOString(),
  } as any);
  expect(await prisma.asset.count()).toBe(1);
  expect((await listActions()).length).toBe(2);
});

it("upserts a review once per action", async () => {
  const a = await createAction({
    assetName: "BTC",
    market: "WEB3",
    actionType: "BUY",
    strategyType: "SHORT_TERM_SENTIMENT",
    time: new Date().toISOString(),
  } as any);
  await upsertReview({ actionId: a.id, score: 7, thesisCorrect: true });
  await upsertReview({ actionId: a.id, score: 5 });
  expect(await prisma.investmentReview.count()).toBe(1);
  const r = await prisma.investmentReview.findUnique({
    where: { actionId: a.id },
  });
  expect(r?.score).toBe(5);
});

it("revises a skill into a new version", async () => {
  const s = await createSkill({
    name: "Do not chase",
    market: "A_SHARES",
    strategyType: "SHORT_TERM_SENTIMENT",
    relatedCaseIds: [],
  });
  const v2 = await reviseSkill(s.id, {
    name: "Do not chase after a high-volume breakout day",
    market: "A_SHARES",
    strategyType: "SHORT_TERM_SENTIMENT",
    relatedCaseIds: [],
  });
  expect(v2.version).toBe(2);
  expect(v2.previousVersionId).toBe(s.id);
});
```

- [ ] **Step 2: Run → FAIL.** Run: `npm test -- tests/storage/repositories.test.ts`.

- [ ] **Step 3: Implement `lib/storage/json.ts`**

```ts
export function parseIds(s: string): string[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export function stringifyIds(a: string[]): string {
  return JSON.stringify(a ?? []);
}
```

- [ ] **Step 4: Implement `lib/storage/actions.ts`**

```ts
import { prisma } from "./prisma";
import type { ActionInputT } from "@/lib/types";

const include = { asset: true, tags: true, review: true } as const;

async function resolveAsset(input: ActionInputT) {
  if (input.ticker) {
    return prisma.asset.upsert({
      where: { ticker_market: { ticker: input.ticker, market: input.market } },
      update: { name: input.assetName },
      create: {
        name: input.assetName,
        ticker: input.ticker,
        market: input.market,
      },
    });
  }
  const existing = await prisma.asset.findFirst({
    where: { name: input.assetName, market: input.market, ticker: null },
  });
  return (
    existing ??
    prisma.asset.create({
      data: { name: input.assetName, market: input.market },
    })
  );
}

function tagConnect(tags?: string[]) {
  return (tags ?? []).map((name) => ({ where: { name }, create: { name } }));
}

export async function createAction(input: ActionInputT) {
  const asset = await resolveAsset(input);
  return prisma.investmentAction.create({
    data: {
      assetId: asset.id,
      market: input.market,
      actionType: input.actionType,
      strategyType: input.strategyType,
      time: new Date(input.time),
      positionSize: input.positionSize,
      entryPrice: input.entryPrice,
      targetPrice: input.targetPrice,
      reason: input.reason,
      marketContext: input.marketContext,
      emotionalState: input.emotionalState,
      expectedOutcome: input.expectedOutcome,
      stopLoss: input.stopLoss,
      takeProfit: input.takeProfit,
      confidence: input.confidence,
      notes: input.notes,
      tags: { connectOrCreate: tagConnect(input.tags) },
    },
    include,
  });
}

export function getAction(id: string) {
  return prisma.investmentAction.findUnique({ where: { id }, include });
}

export interface ActionFilter {
  market?: string;
  strategyType?: string;
  reviewed?: boolean;
  q?: string;
}
export async function listActions(filter: ActionFilter = {}) {
  return prisma.investmentAction.findMany({
    where: {
      market: filter.market,
      strategyType: filter.strategyType,
      review:
        filter.reviewed === undefined
          ? undefined
          : filter.reviewed
            ? { isNot: null }
            : { is: null },
      ...(filter.q
        ? {
            OR: [
              { reason: { contains: filter.q } },
              { notes: { contains: filter.q } },
              { asset: { name: { contains: filter.q } } },
            ],
          }
        : {}),
    },
    include,
    orderBy: { time: "desc" },
  });
}

export function updateAction(id: string, data: Record<string, unknown>) {
  return prisma.investmentAction.update({ where: { id }, data, include });
}
```

Note: Prisma's relation filter is `review: { is: null }` for "no review". The composite unique accessor is `ticker_market`. `findFirst` casing: use `prisma.asset.findFirst`.

- [ ] **Step 5: Implement `reviews.ts`, `skills.ts`, `decisionChecks.ts`, `profile.ts`**

`reviews.ts`:

```ts
import { prisma } from "./prisma";
import type { ReviewInputT } from "@/lib/types";
export function upsertReview(input: ReviewInputT) {
  const { actionId, ...rest } = input;
  return prisma.investmentReview.upsert({
    where: { actionId },
    update: rest,
    create: { actionId, ...rest },
  });
}
export function getReviewByAction(actionId: string) {
  return prisma.investmentReview.findUnique({ where: { actionId } });
}
```

`skills.ts`:

```ts
import { prisma } from "./prisma";
import { stringifyIds } from "./json";
import type { SkillDraftT } from "@/lib/types";
type SkillData = SkillDraftT & { evolutionNotes?: string };
function toData(d: SkillData) {
  const { relatedCaseIds, ...rest } = d;
  return { ...rest, relatedCaseIds: stringifyIds(relatedCaseIds ?? []) };
}
export function createSkill(d: SkillData) {
  return prisma.investmentSkill.create({
    data: toData(d),
    include: { tags: true },
  });
}
export function getSkill(id: string) {
  return prisma.investmentSkill.findUnique({
    where: { id },
    include: { tags: true },
  });
}
export function listSkills() {
  return prisma.investmentSkill.findMany({
    include: { tags: true },
    orderBy: { updatedAt: "desc" },
  });
}
export function reviseSkill(prevId: string, d: SkillData) {
  return prisma.investmentSkill
    .create({
      data: {
        ...toData(d),
        version: { increment: 0 } as any,
        previousVersionId: prevId,
      } as any,
      include: { tags: true },
    })
    .then(async (created) => {
      // set version = previous.version + 1
      const prev = await prisma.investmentSkill.findUnique({
        where: { id: prevId },
      });
      return prisma.investmentSkill.update({
        where: { id: created.id },
        data: { version: (prev?.version ?? 1) + 1 },
        include: { tags: true },
      });
    });
}
```

(Implementer note: simpler is to read `prev` first, then create with the computed version. Use whichever is clean; the test only asserts `version===2` and `previousVersionId===prevId`.)

`decisionChecks.ts`:

```ts
import { prisma } from "./prisma";
import { stringifyIds } from "./json";
import type { DecisionInputT, DecisionReport } from "@/lib/types";
export function createDecisionCheck(input: DecisionInputT, r: DecisionReport) {
  return prisma.decisionCheck.create({
    data: {
      rawInput: JSON.stringify(input),
      market: input.market,
      strategyType: input.strategyType,
      summary: r.summary,
      similarCaseIds: stringifyIds(r.similarCaseIds),
      relevantSkillIds: stringifyIds(r.relevantSkillIds),
      matchedPatternIds: stringifyIds(r.matchedPatternIds),
      riskFlags: JSON.stringify(r.riskFlags),
      missingAssumptions: JSON.stringify(r.missingAssumptions),
      suggestedQuestions: JSON.stringify(r.suggestedQuestions),
      rationalityScore: r.rationalityScore,
      classification: r.classification,
      trafficLight: r.trafficLight,
      recommendation: r.recommendation,
    },
  });
}
export function listDecisionChecks() {
  return prisma.decisionCheck.findMany({ orderBy: { createdAt: "desc" } });
}
export function getDecisionCheck(id: string) {
  return prisma.decisionCheck.findUnique({ where: { id } });
}
```

`profile.ts`:

```ts
import { prisma } from "./prisma";
export function getProfile() {
  return prisma.userProfile.upsert({
    where: { id: "singleton" },
    update: {},
    create: { id: "singleton" },
  });
}
export function updateProfile(data: {
  displayName?: string;
  methodologyNotes?: string;
  riskTolerance?: string;
}) {
  return prisma.userProfile.upsert({
    where: { id: "singleton" },
    update: data,
    create: { id: "singleton", ...data },
  });
}
```

- [ ] **Step 6: Run → PASS.** Run: `npm test -- tests/storage/repositories.test.ts`. Fix casing issues (`findFirst`) until green.

- [ ] **Step 7: Commit** `git add -A && git commit -m "feat: storage repositories with asset dedup, review upsert, skill versioning"`

---

### Task 5: AI provider interface, prompts, Fallback + Anthropic

**Files:**

- Create: `lib/prompts/system.ts`, `lib/prompts/record.ts`, `lib/prompts/review.ts`, `lib/prompts/extractSkill.ts`, `lib/prompts/decisionCheck.ts`
- Create: `lib/ai/provider.ts` (interface + shared Zod report schema), `lib/ai/fallback.ts`, `lib/ai/anthropic.ts`, `lib/ai/index.ts`
- Test: `tests/ai/fallback.test.ts`

**Interfaces:**

- Consumes: types (Task 3), storage (Task 4) for context in decisionCheck, search (built Task 6 — to avoid a cycle, `decisionCheck` receives pre-fetched `context` rather than calling search itself).
- Produces:
  - `AIProvider` interface:
    ```ts
    interface AIProvider {
      completeRecord(
        input: Partial<ActionInputT>,
      ): Promise<{ followUpQuestions: string[]; summary: string }>;
      reviewAction(
        action: ActionForAI,
        review: ReviewInputT,
      ): Promise<{
        mismatches: string[];
        insights: string[];
        suggestedLesson: string;
      }>;
      extractSkill(
        action: ActionForAI,
        review: ReviewInputT | null,
      ): Promise<SkillDraftT & { evolutionNotes?: string }>;
      decisionCheck(
        input: DecisionInputT,
        context: DecisionContext,
      ): Promise<DecisionReport>;
    }
    ```
    where `ActionForAI` = action fields the AI needs (asset name, market, strategyType, reason, emotionalState, expectedOutcome, stopLoss, confidence, etc.), and `DecisionContext = { similarActions: ScoredAction[]; relevantSkills: ScoredSkill[]; pastFailures: ScoredAction[] }` (types from search Task 6; define a local minimal interface in provider.ts to avoid import cycle, re-exported by search).
  - `getProvider(): AIProvider` returns `AnthropicProvider` if `process.env.ANTHROPIC_API_KEY`, else `FallbackProvider`.

- [ ] **Step 1: Read the `claude-api` skill** before writing `anthropic.ts` (model id, SDK usage, JSON/tool patterns).

- [ ] **Step 2: Write tests** `tests/ai/fallback.test.ts`

```ts
import { describe, it, expect } from "vitest";
import { FallbackProvider } from "@/lib/ai/fallback";
const ai = new FallbackProvider();

it("asks follow-ups for missing fields", async () => {
  const r = await ai.completeRecord({
    assetName: "BTC",
    market: "WEB3",
    actionType: "BUY",
    strategyType: "SHORT_TERM_SENTIMENT",
  });
  expect(r.followUpQuestions.some((q) => /stop|loss|invalidat/i.test(q))).toBe(
    true,
  );
  expect(r.summary.length).toBeGreaterThan(0);
});

it("flags expectation vs reality mismatch in review", async () => {
  const action = {
    assetName: "BTC",
    market: "WEB3",
    strategyType: "SHORT_TERM_SENTIMENT",
    expectedOutcome: "quick 20% bounce",
    confidence: 5,
    stopLoss: null,
  } as any;
  const r = await ai.reviewAction(action, {
    actionId: "x",
    actualOutcome: "dropped 15%",
    thesisCorrect: false,
    score: 3,
  });
  expect(r.mismatches.length).toBeGreaterThan(0);
  expect(r.suggestedLesson.length).toBeGreaterThan(0);
});

it("decision check goes RED on matched failure pattern", async () => {
  const ctx = {
    similarActions: [],
    relevantSkills: [],
    pastFailures: [{ action: { id: "p1" }, score: 5 } as any],
  };
  const r = await ai.decisionCheck(
    {
      market: "A_SHARES",
      strategyType: "SHORT_TERM_SENTIMENT",
      emotionalState: "fomo",
    } as any,
    ctx as any,
  );
  expect(r.trafficLight).toBe("RED");
  expect([
    "AVOID_IMPULSIVE_ACTION",
    "WAIT",
    "REDUCE_POSITION",
    "CLARIFY_THESIS",
  ]).toContain(r.recommendation);
});

it("decision check YELLOW when assumptions missing, GREEN when complete & calm", async () => {
  const y = await ai.decisionCheck(
    { market: "US_STOCKS", strategyType: "LONG_TERM_VALUE" } as any,
    { similarActions: [], relevantSkills: [], pastFailures: [] } as any,
  );
  expect(y.trafficLight).toBe("YELLOW");
  const g = await ai.decisionCheck(
    {
      market: "US_STOCKS",
      strategyType: "LONG_TERM_VALUE",
      thesis: "earnings compounding",
      stopLoss: "-15%",
      invalidation: "thesis broken if margins fall",
      exitPlan: "trim at fair value",
      positionSize: "3%",
    } as any,
    { similarActions: [], relevantSkills: [], pastFailures: [] } as any,
  );
  expect(g.trafficLight).toBe("GREEN");
});

it("extracts a specific, non-generic skill", async () => {
  const action = {
    assetName: "ChinaThemeX",
    market: "A_SHARES",
    strategyType: "SHORT_TERM_SENTIMENT",
    emotionalState: "fomo",
    marketContext: "high-volume climax day",
  } as any;
  const s = await ai.extractSkill(action, {
    actionId: "x",
    whatWentWrong: "chased the top",
    lesson: "wait for pullback",
    score: 3,
  });
  expect(s.name.length).toBeGreaterThan(0);
  expect(s.executionRule && s.executionRule.length).toBeTruthy();
  expect(s.market).toBe("A_SHARES");
});
```

- [ ] **Step 3: Run → FAIL.**

- [ ] **Step 4: Implement prompts.** Each prompt module exports a function returning a string. `system.ts` exports `SYSTEM_TONE` (the coach persona + hard rules: no buy/sell, no price prediction; always probe thesis/invalidation/max loss/planned-vs-emotional/prior-mistakes/value-vs-sentiment/exit). The four builders embed `SYSTEM_TONE` and instruct the model to return strict JSON matching the relevant schema (give the exact JSON shape in the prompt). Keep them concise.

- [ ] **Step 5: Implement `lib/ai/provider.ts`** — the `AIProvider` interface, the local `ScoredAction/ScoredSkill/DecisionContext` interfaces, and a `ReportSchema` Zod object validating `DecisionReport` (enums constrained to the unions). Export `ActionForAI` type.

- [ ] **Step 6: Implement `lib/ai/fallback.ts`** — deterministic logic:
  - `completeRecord`: push a question for each empty important field (reason, emotionalState, stopLoss, expectedOutcome, takeProfit, confidence, positionSize); summary = `"<actionType> <assetName> (<market>, <strategy>)"`.
  - `reviewAction`: build `mismatches` by comparing: `thesisCorrect===false` → "thesis did not hold"; `expectedOutcome` present and `score<=4` → "outcome fell short of expectation"; `confidence>=4 && score<=4` → "high confidence but poor result (overconfidence?)"; `!action.stopLoss` → "no stop-loss was defined". `insights` from whatWentWrong/right. `suggestedLesson` templated from lesson or the strongest mismatch.
  - `extractSkill`: compose a specific skill — name from scenario+strategy (e.g. `"<Market> <strategy> entry discipline: <short context>"`), scenario from marketContext, triggerConditions from emotionalState+context, negativeExample from whatWentWrong, executionRule a concrete rule ("only allow a small trial position unless stop-loss and exit are pre-defined"), riskWarning, invalidationCondition. Never output generic "don't be greedy".
  - `decisionCheck`: compute `missingAssumptions` from absent thesis/stopLoss/invalidation/exitPlan/positionSize; `riskFlags` includes emotional-state flags (`/fomo|revenge|panic|greed|excited/i`) and any `pastFailures`; `matchedPatternIds` from `pastFailures.map(a=>a.action.id)`; `trafficLight`: RED if pastFailures non-empty OR (emotional flag AND missing stop), else YELLOW if missingAssumptions non-empty, else GREEN; `rationalityScore` = 10 − 1.5×missing − 2×(emotional flags) clamped 1..10; `classification`: EMOTIONAL if emotional flag, PLANNED if no missing + no flag, else UNCLEAR; `recommendation`: RED→AVOID_IMPULSIVE_ACTION (or REDUCE_POSITION if size given), YELLOW→CLARIFY_THESIS or WAIT, GREEN→PROCEED_WITH_PLAN; `suggestedQuestions` from missing assumptions phrased as the coach questions; `similarCaseIds`/`relevantSkillIds` from context.

- [ ] **Step 7: Implement `lib/ai/anthropic.ts`** — `AnthropicProvider implements AIProvider`. Uses `@anthropic-ai/sdk`, model `claude-opus-4-8`, sends `SYSTEM_TONE` as system + the per-flow prompt as user, requests JSON, parses, validates with the flow's Zod schema; **on any error or validation failure, delegate to a `FallbackProvider` instance** (so the UI never breaks). Construct client lazily from `process.env.ANTHROPIC_API_KEY`.

- [ ] **Step 8: Implement `lib/ai/index.ts`**

```ts
import { FallbackProvider } from "./fallback";
import { AnthropicProvider } from "./anthropic";
import type { AIProvider } from "./provider";
export function getProvider(): AIProvider {
  return process.env.ANTHROPIC_API_KEY
    ? new AnthropicProvider()
    : new FallbackProvider();
}
export type { AIProvider } from "./provider";
```

- [ ] **Step 9: Run → PASS.** Run: `npm test -- tests/ai/fallback.test.ts`. Iterate fallback thresholds until all assertions pass.

- [ ] **Step 10: Commit** `git add -A && git commit -m "feat: AI provider abstraction, prompts, deterministic fallback, Anthropic impl"`

---

### Task 6: Search module

**Files:**

- Create: `lib/search/index.ts`
- Test: `tests/search/search.test.ts`

**Interfaces:**

- Consumes: `prisma`, types.
- Produces:
  - `SearchQuery` interface: `{ q?; market?; strategyType?; tags?: string[]; dateFrom?; dateTo?; minScore?; maxScore?; thesisCorrect?; minConfidence?; types?: ("action"|"skill")[] }`.
  - `ScoredAction = { action, score }`, `ScoredSkill = { skill, score }` (re-export the shapes provider.ts expects).
  - `search(query): Promise<{ actions: ScoredAction[]; skills: ScoredSkill[] }>`.
  - `findSimilarActions(seed, limit?)`, `findSimilarSkills(seed, limit?)`, `findPastFailures(seed, limit?)` (failures = actions whose review.score<=4 or thesisCorrect=false), used by decision-check API to build `DecisionContext`.
  - Scoring: keyword token overlap across asset name/reason/notes/marketContext + exact market/strategy bonus + tag match bonus. Stable interface; internals replaceable by vectors later.

- [ ] **Step 1: Write tests** covering: keyword finds the right action; market filter narrows; `minConfidence`/`thesisCorrect` filters; `findPastFailures` returns only losing/failed-thesis actions; ranking puts the better keyword match first.

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement `lib/search/index.ts`** with the interfaces above. Use Prisma `where` for structured filters, then in-memory keyword scoring for `q`/seed.

- [ ] **Step 4: Run → PASS.**

- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: filtered keyword search with RAG-ready interface"`

---

### Task 7: API routes

**Files:**

- Create: `app/api/actions/route.ts` (GET list w/ filters, POST create), `app/api/actions/[id]/route.ts` (GET, PATCH), `app/api/actions/complete/route.ts` (POST → completeRecord), `app/api/reviews/route.ts` (POST upsert), `app/api/reviews/assist/route.ts` (POST → reviewAction), `app/api/skills/route.ts` (GET, POST create), `app/api/skills/[id]/route.ts` (GET, POST revise), `app/api/skills/extract/route.ts` (POST → extractSkill), `app/api/decision-checks/route.ts` (GET list, POST → build context via search + provider.decisionCheck + persist), `app/api/search/route.ts` (GET), `app/api/profile/route.ts` (GET, PATCH)
- Test: `tests/api/routes.test.ts`

**Interfaces:**

- Consumes: storage, search, `getProvider`, Zod input schemas. All POST bodies validated with the Task 3 Zod schemas; invalid → 400 with `{ error }`.
- Produces: JSON REST endpoints the UI calls. Decision-check route orchestrates: validate `DecisionInput` → `findSimilarActions/Skills` + `findPastFailures` → `getProvider().decisionCheck(input, context)` → `createDecisionCheck` → return `{ report, id }`.

- [ ] **Step 1: Write tests** `tests/api/routes.test.ts` — import each route's handler directly and call with a `new Request(...)`. Assert: POST `/api/actions` with valid body → 200 + action json; invalid → 400; POST `/api/decision-checks` → 200 + report with a valid `trafficLight`/`recommendation`; GET `/api/search?q=...` → shape `{actions,skills}`. Use FallbackProvider (no key set).

- [ ] **Step 2: Run → FAIL.**

- [ ] **Step 3: Implement routes.** Each handler: parse body/query, validate, call storage/provider, return `Response.json(...)`. Keep handlers thin — all logic already lives in storage/ai/search. Reset DB rows relevant to the test in `beforeEach`.

- [ ] **Step 4: Run → PASS.**

- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: REST API routes for actions, reviews, skills, decision-checks, search, profile"`

---

### Task 8: UI — shared shell & Actions (record / list / detail)

**Files:**

- Create: `app/components/Nav.tsx`, `app/components/Field.tsx` (labeled input/select/textarea helpers), `app/components/Card.tsx`, `lib/client.ts` (typed `fetch` helpers)
- Create: `app/actions/page.tsx` (list + filters + search box), `app/actions/new/page.tsx` (record form + "Help me complete" calling `/api/actions/complete`), `app/actions/[id]/page.tsx` (detail; links to review + extract-skill)
- Modify: `app/layout.tsx` (add `<Nav/>`)
- Test: `tests/ui/actionForm.test.tsx`

**Interfaces:**

- Consumes: API routes (Task 7).
- Produces: working create/list/detail for actions. Record form has every spec field; "Help me complete" shows AI follow-up questions inline without blocking submit.

- [ ] **Step 1: Write a component test** for the record form: renders all required fields; submitting with empty asset name shows a validation message; filling required fields enables submit. (Mock `fetch`.)
- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement** `lib/client.ts`, shared components, and the three Actions pages. List page reads `/api/actions` with filter querystring (market, strategy, reviewed, q). Detail shows fields + review status + buttons.
- [ ] **Step 4: Run → PASS.** Also manually verify `npm run dev` → `/actions/new` creates a record.
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: app shell + Actions record/list/detail UI"`

---

### Task 9: UI — Review flow

**Files:**

- Create: `app/reviews/[actionId]/page.tsx` (review form for one action; "Compare with original" calls `/api/reviews/assist` and shows mismatches/insights/suggested lesson; submit posts to `/api/reviews`; offers "Make this a skill" → links to extract)
- Modify: `app/actions/[id]/page.tsx` (add "Review" link/CTA)
- Test: `tests/ui/reviewForm.test.tsx`

- [ ] **Step 1: Test** — renders all review fields; "Compare" renders returned mismatches. (Mock fetch.)
- [ ] **Step 2: FAIL → 3: Implement → 4: PASS.**
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: Review flow UI with expectation-vs-reality comparison"`

---

### Task 10: UI — Skills (list / new / detail + versioning)

**Files:**

- Create: `app/skills/page.tsx` (list, latest versions), `app/skills/new/page.tsx` (manual create OR prefilled from `?fromAction=<id>` via `/api/skills/extract`), `app/skills/[id]/page.tsx` (detail + "Evolve this skill" → posts revise to `/api/skills/[id]`, shows version chain)
- Test: `tests/ui/skillForm.test.tsx`

- [ ] **Step 1: Test** — extract prefill populates the form; evolve submits a revise. (Mock fetch.)
- [ ] **Step 2: FAIL → 3: Implement → 4: PASS.**
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: Skills UI with extraction prefill and evolution"`

---

### Task 11: UI — Decision Check (traffic light)

**Files:**

- Create: `app/decision-check/page.tsx` (input form → POST `/api/decision-checks` → render report: traffic-light banner Green/Yellow/Red, summary, similar cases, relevant skills, risk flags, missing assumptions, suggested questions, rationality score, classification, recommendation), `app/decision-check/history/page.tsx` (list past checks)
- Create: `app/components/TrafficLight.tsx`
- Test: `tests/ui/decisionCheck.test.tsx`

- [ ] **Step 1: Test** — given a mocked RED report, banner shows red + recommendation text; GREEN shows green. (Mock fetch.)
- [ ] **Step 2: FAIL → 3: Implement → 4: PASS.**
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: Decision Check UI with traffic-light report"`

---

### Task 12: UI — Cockpit Dashboard

**Files:**

- Create: `app/page.tsx` (replace placeholder), `lib/dashboard.ts` (server-side aggregation: pendingReviews, recentSkills, strategyPerformance, topMistakes (empty until V1.5 pattern engine), todaysFocus (derived from topMistakes or, until V1.5, from most recent low-score review))
- Test: `tests/dashboard.test.ts` (aggregation functions, not rendering)

**Interfaces:**

- Produces: `getDashboard(): Promise<DashboardData>` with `{ counts, pendingReviews, recentSkills, strategyPerformance, topMistakes, todaysFocus }`. `strategyPerformance` per strategy: `{ reviewedCases, thesisAccuracy, avgScore, avgConfidence }`.

- [ ] **Step 1: Test** `getDashboard` computes strategy performance and pending reviews from seeded rows.
- [ ] **Step 2: FAIL → 3: Implement** `lib/dashboard.ts` + render cockpit sections (Today's Focus, Pending Reviews, Top Mistakes [empty-state copy], Strategy Performance, Recent Skills, Quick Actions). **→ 4: PASS.**
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: cockpit dashboard with strategy performance and pending reviews"`

---

### Task 13: UI — Search page & Settings

**Files:**

- Create: `app/search/page.tsx` (filter form → `/api/search`, renders typed results linking to detail pages), `app/settings/page.tsx` (UserProfile form → `/api/profile`)
- Test: `tests/ui/search.test.tsx` (renders results from a mocked response)

- [ ] **Step 1: Test → 2: FAIL → 3: Implement → 4: PASS.**
- [ ] **Step 5: Commit** `git add -A && git commit -m "feat: search page and settings/profile UI"`

---

### Task 14: README & final verification

**Files:**

- Create: `README.md`
- Test: full suite + manual run

- [ ] **Step 1: Write `README.md`** covering: project vision; setup (`npm install`, `cp .env.example .env`, `npx prisma db push`, optional `npm run db:seed`, `npm run dev`); how the offline fallback vs Anthropic key works (model `claude-opus-4-8`); data model (entity list + the four flows + learning flywheel diagram); core workflows; V1.5/V2/V3/V4 roadmap; constraints (no trading/advice/prediction).
- [ ] **Step 2: Run full suite.** Run: `npm test`. Expected: all green.
- [ ] **Step 3: Manual smoke.** Run: `npm run dev`; verify each of `/`, `/actions/new`, review, `/skills`, `/decision-check`, `/search`, `/settings` works with no API key.
- [ ] **Step 4: Commit** `git add -A && git commit -m "docs: README with vision, setup, data model, workflows, roadmap"`

---

## Self-Review

**Spec coverage (V1 scope):** Record (T7,T8), Review + expectation-vs-reality (T5,T7,T9), Extract Skill + versioning (T4,T5,T7,T10), Decision Check + traffic light + fixed recommendation set (T3,T5,T7,T11), Cockpit dashboard incl. strategy performance & pending reviews (T12), Search with filters + RAG-ready interface (T6,T13), Settings/UserProfile (T4,T7,T13), AI offline fallback (T5), constraints/tone (T5 system prompt + copy). Journal/Pattern Engine/Markdown export are intentionally V1.5 (schema tables exist from T2; dashboard Top Mistakes/Today's Focus render empty-state until then).

**Placeholder scan:** Non-UI tasks carry full code. UI tasks (8–13) specify exact files, the API each calls, and a component test, with implementation described concretely rather than pasted line-by-line (appropriate for React pages following one shared component/client pattern established in T8).

**Type consistency:** `ActionInputT/ReviewInputT/SkillDraftT/DecisionInputT/DecisionReport` defined in T3 and consumed unchanged in T4–T7. `AIProvider` methods (T5) match the calls in T7. `ScoredAction/ScoredSkill/DecisionContext` defined in T6 and referenced by T5 via a local mirror interface in `provider.ts` to avoid an import cycle — implementer must keep these field names (`action`, `skill`, `score`) identical.
