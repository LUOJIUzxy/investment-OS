/**
 * lib/memory.ts — Agent memory loop (Phase 1).
 * Keyword retrieval of the user's existing knowledge to inject into the
 * /discuss coach prompt. Stable interface — RAG-swappable later (NFR-5).
 */
import { prisma } from "@/lib/storage/prisma";

export interface RelevantMemoryContext {
  principles: { id: string; title: string; content: string }[];
  insights: { id: string; title: string; content: string }[];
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

  // `id` is a deterministic tie-break: rank() is a stable sort, so when two
  // rows tie on keyword score the DB order decides — without it, same-millisecond
  // `updatedAt` ties surface non-deterministically (cf. listConversations).
  const order = [{ updatedAt: "desc" as const }, { id: "desc" as const }];
  const [principles, insights, skills, patterns] = await Promise.all([
    prisma.investmentPrinciple.findMany({ orderBy: order }),
    prisma.investmentInsight.findMany({ orderBy: order }),
    prisma.investmentSkill.findMany({ orderBy: order }),
    prisma.mistakePattern.findMany({ orderBy: order }),
  ]);

  return {
    principles: rank(
      principles,
      tokens,
      (p) => [p.title, p.content],
      limit,
    ).map((p) => ({
      id: p.id,
      title: p.title,
      content: p.content,
    })),
    insights: rank(insights, tokens, (i) => [i.title, i.content], limit).map(
      (i) => ({
        id: i.id,
        title: i.title,
        content: i.content,
      }),
    ),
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
  };
}
