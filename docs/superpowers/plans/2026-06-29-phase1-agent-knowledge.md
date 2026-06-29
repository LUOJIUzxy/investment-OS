# Phase 1: Agent Knowledge System — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade `/discuss` chat so the coach reasons in abstraction layers, asks one sharp core question (not a checklist), and references the user's existing knowledge — backed by a keyword memory-retrieval function and confidence fields on stored knowledge.

**Architecture:** A dedicated coach chat system prompt (`lib/prompts/discuss.ts`) replaces the JSON-oriented `SYSTEM_TONE` _for free-form chat only_. Before each reply, the messages route retrieves relevant memory via a new `retrieveRelevantMemory()` (keyword search reusing the existing `tokenize`/`keywordScore` helpers) and injects it into the prompt. New `confidenceScore` (0–100) + `confidenceReason` columns are added additively to the knowledge models, leaving the legacy 1–5 `confidence` untouched.

**Tech Stack:** Next.js (App Router, route handlers), TypeScript, Prisma (SQLite dev), Zod, Anthropic SDK (`claude-opus-4-8`), Vitest.

## Global Constraints

- **Confidence scale conflict — RESOLVED additively.** The existing `confidence` column/field is firmly **1–5** everywhere (`InvestmentAction`, `InvestmentSkill`, `InvestmentInsight`, all distillation drafts: `z.number().int().min(1).max(5)`). The spec's new confidence is **0–100**. Do NOT repurpose the 1–5 column. Add NEW nullable fields `confidenceScore Int?` (0–100) and `confidenceReason String?`. Leave every existing `confidence` field/column unchanged.
- **Do NOT modify or reuse `SYSTEM_TONE`** (`lib/prompts/system.ts`) for chat. It mandates _"ALWAYS respond in strict JSON"_ and is shared by the record/review/skill/decision/journal/distill prompts. Chat needs prose. Introduce a separate prompt module instead.
- **`InvestmentPrinciple` does not exist yet** (reserved for V1.2 — `relatedPrincipleIds` is a placeholder column). Phase 1 covers confidence + memory for **Insight, Skill, MistakePattern** only. Where memory/principles are referenced, return an empty `principles: []`. Add a `// V1.2: Principle model` marker comment so the gap is visible.
- **Chat hard rules are preserved verbatim:** never give buy/sell advice, never predict prices/targets. Carry these into the new discuss prompt.
- **AD-5 unchanged:** free-form chat still requires `ANTHROPIC_API_KEY`; the route already returns 503 when unset. Memory retrieval is DB-only and runs regardless of the key.
- **Memory retrieval must stay behind a stable interface** (`retrieveRelevantMemory`) so RAG can replace keyword search later (mirrors the existing `findRelatedInsights` NFR-5 note).
- Test runner: `npx vitest run <path>`. Tests reset tables with `prisma.<model>.deleteMany()` in `beforeEach` and `prisma.$disconnect()` in `afterAll` (see `tests/search/relatedInsights.test.ts`).
- Commit after each task with a `feat:`/`test:` Conventional-Commits message.

---

## File Structure

- `prisma/schema.prisma` — **modify**: add `confidenceScore`/`confidenceReason` to `InvestmentInsight`, `InvestmentSkill`, `MistakePattern`.
- `lib/types.ts` — **modify**: extend `InsightInput` Zod with the two new optional fields.
- `lib/memory.ts` — **create**: `RelevantMemoryContext` type + `retrieveRelevantMemory()`.
- `lib/prompts/discuss.ts` — **create**: `buildDiscussSystemPrompt(memory)` coach prompt.
- `lib/ai/chat.ts` — **modify**: `chatReply()` takes optional memory, builds system from the discuss prompt.
- `app/api/conversations/[id]/messages/route.ts` — **modify**: retrieve memory before `chatReply`.
- Tests: `tests/storage/confidence.test.ts`, `tests/memory/retrieveRelevantMemory.test.ts`, `tests/prompts/discuss.test.ts`, `tests/ai/chat.test.ts`.

---

### Task 1: Confidence fields on knowledge entities

**Files:**

- Modify: `prisma/schema.prisma` (models `InvestmentInsight`, `InvestmentSkill`, `MistakePattern`)
- Modify: `lib/types.ts:168-181` (`InsightInput`)
- Test: `tests/storage/confidence.test.ts`

**Interfaces:**

- Consumes: nothing (first task).
- Produces:
  - DB columns `confidenceScore Int?` and `confidenceReason String?` on `InvestmentInsight`, `InvestmentSkill`, `MistakePattern`.
  - `InsightInputT` gains optional `confidenceScore?: number` (0–100 int) and `confidenceReason?: string`. `createInsight` already spreads `...scalar`, so no storage change is needed for Insight.

- [ ] **Step 1: Write the failing test**

Create `tests/storage/confidence.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight, getInsight } from "@/lib/storage/insights";

beforeEach(async () => {
  await prisma.investmentInsight.deleteMany();
  await prisma.mistakePattern.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("confidenceScore / confidenceReason persistence", () => {
  it("round-trips on InvestmentInsight via createInsight", async () => {
    const created = await createInsight({
      title: "Compounding requires process continuity",
      content: "One speculative decision can interrupt the whole process.",
      source: "CONVERSATION",
      status: "GROWING",
      confidenceScore: 76,
      confidenceReason: "Personally meaningful; not yet linked to past cases.",
    });
    const fetched = await getInsight(created.id);
    expect(fetched?.confidenceScore).toBe(76);
    expect(fetched?.confidenceReason).toMatch(/past cases/);
  });

  it("exists as nullable columns on MistakePattern", async () => {
    const p = await prisma.mistakePattern.create({
      data: {
        key: "fomo_meme",
        name: "FOMO into memes",
        confidenceScore: 40,
        confidenceReason: "Seen once so far.",
      },
    });
    expect(p.confidenceScore).toBe(40);
    expect(p.confidenceReason).toBe("Seen once so far.");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/storage/confidence.test.ts`
Expected: FAIL — TypeScript/Prisma error that `confidenceScore` is not a known property (column does not exist yet).

- [ ] **Step 3: Add the columns to the schema**

In `prisma/schema.prisma`, add these two lines inside each of `InvestmentInsight`, `InvestmentSkill`, and `MistakePattern` (place after the existing `confidence`/`severity` line, before `createdAt`):

```prisma
  confidenceScore  Int?     // 0-100 (V1.2 knowledge confidence; distinct from legacy 1-5 `confidence`)
  confidenceReason String?
```

Note for `MistakePattern` it has no legacy `confidence` column — just add the two new fields before `createdAt`.

- [ ] **Step 4: Push schema and regenerate the client**

Run: `npx prisma db push && npx prisma generate`
Expected: "Your database is now in sync with your Prisma schema" and client regenerated.

- [ ] **Step 5: Extend the Insight Zod input**

In `lib/types.ts`, inside `InsightInput` (currently lines 168–181), add after the `confidence` line:

```typescript
  confidenceScore: z.number().int().min(0).max(100).optional(),
  confidenceReason: z.string().optional(),
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npx vitest run tests/storage/confidence.test.ts`
Expected: PASS (both tests).

- [ ] **Step 7: Commit**

```bash
git add prisma/schema.prisma lib/types.ts tests/storage/confidence.test.ts
git commit -m "feat: add 0-100 confidenceScore/confidenceReason to knowledge models"
```

---

### Task 2: `retrieveRelevantMemory()` keyword search

**Files:**

- Create: `lib/memory.ts`
- Test: `tests/memory/retrieveRelevantMemory.test.ts`

**Interfaces:**

- Consumes: `prisma` from `@/lib/storage/prisma`; the keyword approach mirrors `tokenize`/`keywordScore` in `lib/search/index.ts` (re-implemented locally to avoid widening the search module's public surface).
- Produces:

```typescript
export interface RelevantMemoryContext {
  insights: { id: string; title: string; content: string }[];
  principles: never[]; // V1.2: Principle model not yet defined — always []
  skills: {
    id: string;
    name: string;
    scenario: string | null;
    executionRule: string | null;
  }[];
  mistakePatterns: {
    id: string;
    key: string;
    name: string;
    description: string | null;
  }[];
  actions: { id: string; assetName: string | null; reason: string | null }[];
  reviews: {
    id: string;
    lesson: string | null;
    whatWentWrong: string | null;
  }[];
  conversations: { id: string; title: string | null; summary: string | null }[];
}

export async function retrieveRelevantMemory(input: {
  conversationId?: string;
  latestUserMessage: string;
  limit?: number;
}): Promise<RelevantMemoryContext>;
```

- [ ] **Step 1: Write the failing test**

Create `tests/memory/retrieveRelevantMemory.test.ts`:

```typescript
import { describe, it, expect, beforeEach, afterAll } from "vitest";
import { prisma } from "@/lib/storage/prisma";
import { createInsight } from "@/lib/storage/insights";
import { retrieveRelevantMemory } from "@/lib/memory";

beforeEach(async () => {
  await prisma.investmentInsight.deleteMany();
  await prisma.mistakePattern.deleteMany();
  await prisma.tag.deleteMany();
});
afterAll(async () => {
  await prisma.$disconnect();
});

describe("retrieveRelevantMemory", () => {
  it("surfaces keyword-matching insights and excludes unrelated ones", async () => {
    await createInsight({
      title: "Protect the compounding process",
      content:
        "A speculative bet can interrupt compounding and reset the game.",
      source: "CONVERSATION",
      status: "GROWING",
    });
    await createInsight({
      title: "Cash buffer for drawdowns",
      content: "Keep dry powder so forced selling never happens.",
      source: "MANUAL",
      status: "DRAFT",
    });

    const mem = await retrieveRelevantMemory({
      latestUserMessage:
        "I feel tempted to make a speculative bet that could interrupt my compounding",
    });

    const titles = mem.insights.map((i) => i.title);
    expect(titles).toContain("Protect the compounding process");
    expect(titles).not.toContain("Cash buffer for drawdowns");
    expect(mem.principles).toEqual([]);
  });

  it("surfaces mistake patterns by keyword", async () => {
    await prisma.mistakePattern.create({
      data: {
        key: "fomo",
        name: "FOMO chasing",
        description: "Buying because everyone is making money.",
      },
    });
    const mem = await retrieveRelevantMemory({
      latestUserMessage:
        "Everyone is making money on this meme coin and I have FOMO",
    });
    expect(mem.mistakePatterns.map((p) => p.key)).toContain("fomo");
  });

  it("returns empty arrays when nothing matches", async () => {
    const mem = await retrieveRelevantMemory({
      latestUserMessage: "zzz unrelated text",
    });
    expect(mem.insights).toEqual([]);
    expect(mem.mistakePatterns).toEqual([]);
    expect(mem.conversations).toEqual([]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/memory/retrieveRelevantMemory.test.ts`
Expected: FAIL — cannot find module `@/lib/memory`.

- [ ] **Step 3: Implement `lib/memory.ts`**

```typescript
/**
 * lib/memory.ts — Agent memory loop (Phase 1).
 * Keyword retrieval of the user's existing knowledge to inject into the
 * /discuss coach prompt. Stable interface — RAG-swappable later (NFR-5).
 */
import { prisma } from "@/lib/storage/prisma";

export interface RelevantMemoryContext {
  insights: { id: string; title: string; content: string }[];
  principles: never[]; // V1.2: Principle model not yet defined — always []
  skills: {
    id: string;
    name: string;
    scenario: string | null;
    executionRule: string | null;
  }[];
  mistakePatterns: {
    id: string;
    key: string;
    name: string;
    description: string | null;
  }[];
  actions: { id: string; assetName: string | null; reason: string | null }[];
  reviews: {
    id: string;
    lesson: string | null;
    whatWentWrong: string | null;
  }[];
  conversations: { id: string; title: string | null; summary: string | null }[];
}

function tokenize(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2);
}

function score(
  tokens: string[],
  ...fields: (string | null | undefined)[]
): number {
  if (tokens.length === 0) return 0;
  const hay = new Set(fields.flatMap(tokenize));
  return tokens.reduce((acc, t) => acc + (hay.has(t) ? 1 : 0), 0);
}

/** Generic: score rows against tokens, keep score>0, sort desc, cap, map out. */
function rank<T>(
  rows: T[],
  tokens: string[],
  textOf: (r: T) => (string | null | undefined)[],
  limit: number,
): T[] {
  return rows
    .map((r) => ({ r, s: score(tokens, ...textOf(r)) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.r);
}

export async function retrieveRelevantMemory(input: {
  conversationId?: string;
  latestUserMessage: string;
  limit?: number;
}): Promise<RelevantMemoryContext> {
  const limit = input.limit ?? 3;
  const tokens = tokenize(input.latestUserMessage);

  const [insights, skills, patterns, actions, reviews, conversations] =
    await Promise.all([
      prisma.investmentInsight.findMany({ orderBy: { updatedAt: "desc" } }),
      prisma.investmentSkill.findMany({ orderBy: { updatedAt: "desc" } }),
      prisma.mistakePattern.findMany({ orderBy: { updatedAt: "desc" } }),
      prisma.investmentAction.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.investmentReview.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.conversation.findMany({
        orderBy: { updatedAt: "desc" },
        take: 100,
      }),
    ]);

  return {
    insights: rank(insights, tokens, (i) => [i.title, i.content], limit).map(
      (i) => ({
        id: i.id,
        title: i.title,
        content: i.content,
      }),
    ),
    principles: [], // V1.2: Principle model not yet defined
    skills: rank(
      skills,
      tokens,
      (s) => [s.name, s.scenario, s.executionRule],
      limit,
    ).map((s) => ({
      id: s.id,
      name: s.name,
      scenario: s.scenario,
      executionRule: s.executionRule,
    })),
    mistakePatterns: rank(
      patterns,
      tokens,
      (p) => [p.name, p.description],
      limit,
    ).map((p) => ({
      id: p.id,
      key: p.key,
      name: p.name,
      description: p.description,
    })),
    actions: rank(actions, tokens, (a) => [a.assetName, a.reason], limit).map(
      (a) => ({
        id: a.id,
        assetName: a.assetName,
        reason: a.reason,
      }),
    ),
    reviews: rank(
      reviews,
      tokens,
      (r) => [r.lesson, r.whatWentWrong],
      limit,
    ).map((r) => ({
      id: r.id,
      lesson: r.lesson,
      whatWentWrong: r.whatWentWrong,
    })),
    conversations: rank(
      conversations.filter((c) => c.id !== input.conversationId), // exclude the active thread
      tokens,
      (c) => [c.title, c.summary],
      limit,
    ).map((c) => ({ id: c.id, title: c.title, summary: c.summary })),
  };
}
```

> Implementer note: verify the column names `assetName`, `reason` (InvestmentAction) and `lesson`, `whatWentWrong` (InvestmentReview) against `prisma/schema.prisma` before running; adjust the `textOf` selectors if a column is named differently. The `ReviewForAI`/`ActionForAI` interfaces in `lib/ai/provider.ts` list the expected field names.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/memory/retrieveRelevantMemory.test.ts`
Expected: PASS (all three tests).

- [ ] **Step 5: Commit**

```bash
git add lib/memory.ts tests/memory/retrieveRelevantMemory.test.ts
git commit -m "feat: add retrieveRelevantMemory keyword memory search"
```

---

### Task 3: Coach discuss system prompt (abstraction + core questioning + memory)

**Files:**

- Create: `lib/prompts/discuss.ts`
- Test: `tests/prompts/discuss.test.ts`

**Interfaces:**

- Consumes: `RelevantMemoryContext` from `@/lib/memory` (Task 2).
- Produces: `export function buildDiscussSystemPrompt(memory: RelevantMemoryContext): string`.

- [ ] **Step 1: Write the failing test**

Create `tests/prompts/discuss.test.ts`:

```typescript
import { describe, it, expect } from "vitest";
import { buildDiscussSystemPrompt } from "@/lib/prompts/discuss";
import type { RelevantMemoryContext } from "@/lib/memory";

const empty: RelevantMemoryContext = {
  insights: [],
  principles: [],
  skills: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  conversations: [],
};

describe("buildDiscussSystemPrompt", () => {
  it("encodes coach behavior: hard rules, single core question, abstraction", () => {
    const p = buildDiscussSystemPrompt(empty);
    expect(p).toMatch(/never give.*buy or sell/i);
    expect(p).toMatch(/price prediction|price target/i);
    expect(p).toMatch(/one .*question/i); // single core question
    expect(p).toMatch(/principle|abstraction|mental model/i); // abstraction layers
    expect(p).not.toMatch(/strict JSON/i); // prose, not JSON
  });

  it("renders a Relevant memory section only when memory exists", () => {
    expect(buildDiscussSystemPrompt(empty)).not.toMatch(/Relevant memory/i);
    const withMem = buildDiscussSystemPrompt({
      ...empty,
      insights: [
        { id: "i1", title: "Protect the compounding process", content: "..." },
      ],
    });
    expect(withMem).toMatch(/Relevant memory/i);
    expect(withMem).toMatch(/Protect the compounding process/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/prompts/discuss.test.ts`
Expected: FAIL — cannot find module `@/lib/prompts/discuss`.

- [ ] **Step 3: Implement `lib/prompts/discuss.ts`**

```typescript
/**
 * lib/prompts/discuss.ts — the /discuss coach chat system prompt.
 * Deliberately SEPARATE from SYSTEM_TONE (which mandates strict JSON and is
 * shared by the extraction prompts). Chat is prose: abstraction-led reflection,
 * one sharp core question, and natural references to the user's own knowledge.
 */
import type { RelevantMemoryContext } from "@/lib/memory";

const BASE = `You are a long-term investment thinking partner — a reflective coach, not a form-filling assistant or a generic chatbot.

HARD RULES (never violate):
- NEVER give direct buy or sell advice.
- NEVER make price predictions or price targets.
- NEVER tell the investor whether to execute a specific trade.

HOW YOU THINK (abstraction):
- Don't just summarize what the user says. Abstract it across layers when useful:
  raw observation -> personal experience -> investment insight -> stable principle
  -> operational skill -> first-principle / generalized mental model.
- Prefer turning an abstract principle into an observable, testable behavior.

HOW YOU RESPOND (coach-style core questioning):
- Reflect briefly, then ask ONE sharp, high-leverage question (at most two).
- Do NOT interrogate with a checklist of five generic questions — that is only for an explicit Decision Check.
- Make the question specific, concrete, and tied to the user's own words.
- Favor the question that best advances the user's thinking toward a behavioral guardrail.

Respond in natural prose. Do not output JSON.`;

function renderMemory(m: RelevantMemoryContext): string {
  const lines: string[] = [];
  for (const i of m.insights) lines.push(`- Insight: ${i.title}`);
  for (const s of m.skills) lines.push(`- Skill: ${s.name}`);
  for (const p of m.mistakePatterns) lines.push(`- Mistake pattern: ${p.name}`);
  if (lines.length === 0) return "";
  return `

Relevant memory from this user's knowledge system (reference it ONLY when it directly improves the conversation — when they repeat a past mistake, contradict a principle, confirm an insight, or propose something that violates a skill; do not overuse it):
${lines.join("\n")}`;
}

export function buildDiscussSystemPrompt(
  memory: RelevantMemoryContext,
): string {
  return BASE + renderMemory(memory);
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/prompts/discuss.test.ts`
Expected: PASS (both tests).

- [ ] **Step 5: Commit**

```bash
git add lib/prompts/discuss.ts tests/prompts/discuss.test.ts
git commit -m "feat: add coach discuss system prompt with abstraction + memory"
```

---

### Task 4: Wire memory + discuss prompt into chat reply

**Files:**

- Modify: `lib/ai/chat.ts:25-45` (`chatReply`)
- Modify: `app/api/conversations/[id]/messages/route.ts:46-54`
- Test: `tests/ai/chat.test.ts`

**Interfaces:**

- Consumes: `buildDiscussSystemPrompt` (Task 3), `RelevantMemoryContext` + `retrieveRelevantMemory` (Task 2).
- Produces: `chatReply(history: ChatTurn[], memory?: RelevantMemoryContext): Promise<string>` — when `memory` is omitted, falls back to an empty context (so existing callers/tests stay valid).

- [ ] **Step 1: Write the failing test**

Create `tests/ai/chat.test.ts`. This verifies the system prompt is built from memory without making a network call, by mocking the Anthropic SDK:

```typescript
import { describe, it, expect, vi, beforeEach } from "vitest";

const createMock = vi.fn();
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    messages = { create: createMock };
  },
}));

import { chatReply } from "@/lib/ai/chat";
import type { RelevantMemoryContext } from "@/lib/memory";

const emptyMem: RelevantMemoryContext = {
  insights: [],
  principles: [],
  skills: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  conversations: [],
};

beforeEach(() => {
  createMock.mockReset();
  createMock.mockResolvedValue({ content: [{ type: "text", text: "ok" }] });
});

describe("chatReply", () => {
  it("uses the discuss coach prompt (not strict-JSON SYSTEM_TONE)", async () => {
    await chatReply([{ role: "USER", content: "hello" }], emptyMem);
    const arg = createMock.mock.calls[0][0];
    expect(arg.system).toMatch(/reflective coach/i);
    expect(arg.system).not.toMatch(/strict JSON/i);
  });

  it("injects relevant memory into the system prompt", async () => {
    await chatReply([{ role: "USER", content: "meme coin fomo" }], {
      ...emptyMem,
      insights: [
        { id: "i1", title: "Protect the compounding process", content: "..." },
      ],
    });
    const arg = createMock.mock.calls[0][0];
    expect(arg.system).toMatch(/Protect the compounding process/);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/ai/chat.test.ts`
Expected: FAIL — `chatReply` still passes `SYSTEM_TONE`, so `system` does not match `/reflective coach/i`.

- [ ] **Step 3: Update `chatReply` in `lib/ai/chat.ts`**

Replace the imports and function body. Change the import line:

```typescript
import { buildDiscussSystemPrompt } from "@/lib/prompts/discuss";
import type { RelevantMemoryContext } from "@/lib/memory";
```

(remove the `SYSTEM_TONE` import.)

Replace the `chatReply` signature and `system` argument:

```typescript
const EMPTY_MEMORY: RelevantMemoryContext = {
  insights: [],
  principles: [],
  skills: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  conversations: [],
};

export async function chatReply(
  history: ChatTurn[],
  memory: RelevantMemoryContext = EMPTY_MEMORY,
): Promise<string> {
  const messages = history
    .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
    .map((m) => ({
      role: m.role === "USER" ? ("user" as const) : ("assistant" as const),
      content: m.content,
    }));

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: buildDiscussSystemPrompt(memory),
    messages,
  });

  const block = response.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") {
    throw new Error("No text block in response");
  }
  return block.text;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/ai/chat.test.ts`
Expected: PASS (both tests).

- [ ] **Step 5: Retrieve memory in the messages route**

In `app/api/conversations/[id]/messages/route.ts`, add the import at the top:

```typescript
import { retrieveRelevantMemory } from "@/lib/memory";
```

Replace the reply block (currently lines ~47–54):

```typescript
const history = await listMessages(id);
let reply: string;
try {
  const memory = await retrieveRelevantMemory({
    conversationId: id,
    latestUserMessage: raw.content,
  });
  reply = await chatReply(history, memory);
} catch (err) {
  console.error("[chat] reply failed:", err);
  return Response.json({ error: "chat_failed" }, { status: 502 });
}
```

- [ ] **Step 6: Run the existing conversations route test to confirm no regression**

Run: `npx vitest run tests/api/conversations.test.ts`
Expected: PASS (memory retrieval over an empty/seeded DB returns empty arrays; reply path unchanged in shape).

> If this test stubs `chatReply`/the provider and asserts a specific call signature, update the stub to accept the optional second `memory` argument.

- [ ] **Step 7: Run the full suite + typecheck**

Run: `npx vitest run && npx tsc --noEmit`
Expected: all tests PASS, no type errors.

- [ ] **Step 8: Commit**

```bash
git add lib/ai/chat.ts "app/api/conversations/[id]/messages/route.ts" tests/ai/chat.test.ts
git commit -m "feat: use coach discuss prompt + relevant memory in /discuss chat"
```

---

## Self-Review

**Spec coverage (Phase 1 items):**

- "Update `/discuss` prompt: stronger abstraction + coach-style core questioning" → Task 3 (`buildDiscussSystemPrompt`) + Task 4 (wired into `chatReply`). ✓
- "Add `confidence` / `confidenceReason` to Insight, Principle, Skill, MistakePattern" → Task 1 adds `confidenceScore`+`confidenceReason` to Insight, Skill, MistakePattern. Principle is explicitly deferred (no model — flagged in Global Constraints). ✓ (with documented gap)
- "Add `retrieveRelevantMemory()` with keyword-based search" → Task 2. ✓
- "Use relevant memory in normal chat responses" → Task 4 (route retrieves; prompt renders; coach instructed to reference it selectively). ✓

**Placeholder scan:** No TBD/TODO/"handle edge cases" placeholders; every code step shows full code. The only deferred item (Principle model) is an explicit, spec-acknowledged V1.2 boundary, not a hidden gap.

**Type consistency:** `RelevantMemoryContext` is defined once in `lib/memory.ts` (Task 2) and imported unchanged by Tasks 3 and 4. `buildDiscussSystemPrompt(memory)` signature matches across Task 3 and Task 4. `chatReply(history, memory?)` matches between the implementation and `tests/ai/chat.test.ts`. `confidenceScore`/`confidenceReason` names are identical across schema, Zod, and tests.

**Known verification point for the implementer:** Task 2's action/review column selectors (`assetName`, `reason`, `lesson`, `whatWentWrong`) are taken from the `ActionForAI`/`ReviewForAI` interfaces; confirm against `prisma/schema.prisma` and adjust if a column differs. This is the one place the plan touches columns not directly read during planning.

---

## Out of Scope (later phases)

- `KnowledgeLink` entity + graph relationships, related-knowledge on detail pages → **Phase 2**.
- `KnowledgeUpdateProposal`, `distillConversation()` update/merge/confirm/deprecate proposals + review UI, confidence scoring of distillation candidates → **Phase 3**.
- Graph-based (vector) retrieval, skill/principle evolution history, graph visualization → **Phase 4**.
- The `InvestmentPrinciple` model itself (needed before Principle confidence/links) — a V1.2 prerequisite that should be sequenced before Phase 3.
