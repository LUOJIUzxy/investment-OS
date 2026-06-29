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
        include: { asset: true },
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
    actions: rank(
      actions,
      tokens,
      (a) => [a.asset.name, a.reason, a.marketContext],
      limit,
    ).map((a) => ({
      id: a.id,
      assetName: a.asset.name,
      reason: a.reason,
    })),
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
