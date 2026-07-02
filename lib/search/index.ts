/**
 * lib/search/index.ts — Task 6: Search module
 *
 * Imports ScoredAction, ScoredSkill, DecisionContext from provider.ts
 * (one-way: provider does NOT import search, so no cycle).
 *
 * Scoring strategy (deterministic, RAG-ready):
 *   1. Prisma WHERE for all structured filters (market, strategyType, tags,
 *      date range on action.time, review score range, thesisCorrect,
 *      minConfidence, mistakePatternKey via patterns relation).
 *   2. In-memory keyword scoring for `q` / seed:
 *      - tokenize lowercase; count token overlap across
 *        asset.name + reason + notes + marketContext (actions)
 *        name + scenario + executionRule + triggerConditions (skills)
 *      - +2 bonus for exact market match
 *      - +2 bonus for exact strategyType match
 *      - +1 per matching tag
 *   3. Sort descending by score; when no `q`, score=0, order by recency.
 */

import { prisma } from "@/lib/storage/prisma";
import type { ScoredAction, ScoredSkill } from "@/lib/ai/provider";
import { filterCurrent } from "@/lib/storage/versioning";

export type { ScoredAction, ScoredSkill };
export type { DecisionContext } from "@/lib/ai/provider";

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

export interface SearchQuery {
  q?: string;
  market?: string;
  strategyType?: string;
  tags?: string[];
  dateFrom?: string;
  dateTo?: string;
  /** min review.score (1-10) */
  minScore?: number;
  /** max review.score (1-10) */
  maxScore?: number;
  thesisCorrect?: boolean;
  /** min action.confidence (1-5) */
  minConfidence?: number;
  mistakePatternKey?: string;
  types?: ("action" | "skill")[];
}

/**
 * Seed shape used by findSimilar* / findPastFailures helpers.
 * Typically derived from a DecisionInput — just enough to score matches.
 */
export interface SearchSeed {
  q?: string;
  market?: string;
  strategyType?: string;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function tokenize(text: string | null | undefined): string[] {
  if (!text) return [];
  return text.toLowerCase().split(/\W+/).filter(Boolean);
}

function keywordScore(
  tokens: string[],
  ...fields: (string | null | undefined)[]
): number {
  if (tokens.length === 0) return 0;
  const haystack = fields.flatMap(tokenize);
  return tokens.reduce((acc, tok) => acc + (haystack.includes(tok) ? 1 : 0), 0);
}

// ---------------------------------------------------------------------------
// Main search function
// ---------------------------------------------------------------------------

export async function search(
  query: SearchQuery,
): Promise<{ actions: ScoredAction[]; skills: ScoredSkill[] }> {
  const includeActions = !query.types || query.types.includes("action");
  const includeSkills = !query.types || query.types.includes("skill");

  const [actions, skills] = await Promise.all([
    includeActions ? fetchActions(query) : Promise.resolve([]),
    includeSkills ? fetchSkills(query) : Promise.resolve([]),
  ]);

  return { actions, skills };
}

// ---------------------------------------------------------------------------
// Actions fetch + score
// ---------------------------------------------------------------------------

async function fetchActions(query: SearchQuery): Promise<ScoredAction[]> {
  const where: Record<string, unknown> = {};

  if (query.market) where.market = query.market;
  if (query.strategyType) where.strategyType = query.strategyType;
  if (query.minConfidence !== undefined) {
    where.confidence = { gte: query.minConfidence };
  }

  // Date range on action.time
  if (query.dateFrom || query.dateTo) {
    const timeFilter: Record<string, Date> = {};
    if (query.dateFrom) timeFilter.gte = new Date(query.dateFrom);
    if (query.dateTo) timeFilter.lte = new Date(query.dateTo);
    where.time = timeFilter;
  }

  // Tags
  if (query.tags?.length) {
    where.tags = { some: { name: { in: query.tags } } };
  }

  // Review filters
  if (
    query.minScore !== undefined ||
    query.maxScore !== undefined ||
    query.thesisCorrect !== undefined
  ) {
    const reviewFilter: Record<string, unknown> = {};
    if (query.minScore !== undefined || query.maxScore !== undefined) {
      const scoreFilter: Record<string, number> = {};
      if (query.minScore !== undefined) scoreFilter.gte = query.minScore;
      if (query.maxScore !== undefined) scoreFilter.lte = query.maxScore;
      reviewFilter.score = scoreFilter;
    }
    if (query.thesisCorrect !== undefined) {
      reviewFilter.thesisCorrect = query.thesisCorrect;
    }
    where.review = { is: reviewFilter };
  }

  // mistakePatternKey
  if (query.mistakePatternKey) {
    where.patterns = { some: { key: query.mistakePatternKey } };
  }

  const rows = await prisma.investmentAction.findMany({
    where,
    include: { asset: true, tags: true, review: true },
    orderBy: { time: "desc" },
  });

  const tokens = tokenize(query.q);

  const scored: ScoredAction[] = rows.map((action) => {
    let score = 0;
    if (tokens.length > 0) {
      score += keywordScore(
        tokens,
        action.asset?.name,
        action.reason,
        action.notes,
        action.marketContext,
      );
      if (query.market && action.market === query.market) score += 2;
      if (query.strategyType && action.strategyType === query.strategyType)
        score += 2;
      score += (action.tags ?? []).filter((t) =>
        tokens.includes(t.name.toLowerCase()),
      ).length;
    }
    return { action, score };
  });

  return scored.sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// Skills fetch + score
// ---------------------------------------------------------------------------

async function fetchSkills(query: SearchQuery): Promise<ScoredSkill[]> {
  const where: Record<string, unknown> = {};

  if (query.market) where.market = query.market;
  if (query.strategyType) where.strategyType = query.strategyType;

  // Tags on skills
  if (query.tags?.length) {
    where.tags = { some: { name: { in: query.tags } } };
  }

  const rows = await prisma.investmentSkill.findMany({
    where,
    include: { tags: true },
    orderBy: { updatedAt: "desc" },
  });

  const tokens = tokenize(query.q);

  const scored: ScoredSkill[] = rows.map((skill) => {
    let score = 0;
    if (tokens.length > 0) {
      score += keywordScore(
        tokens,
        skill.name,
        skill.scenario,
        skill.executionRule,
        skill.triggerConditions,
      );
      if (query.market && skill.market === query.market) score += 2;
      if (query.strategyType && skill.strategyType === query.strategyType)
        score += 2;
      score += (skill.tags ?? []).filter((t) =>
        tokens.includes(t.name.toLowerCase()),
      ).length;
    }
    return { skill, score };
  });

  return scored.sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// Helper: findSimilarActions
// ---------------------------------------------------------------------------

export async function findSimilarActions(
  seed: SearchSeed,
  limit = 5,
): Promise<ScoredAction[]> {
  const results = await fetchActions({
    market: seed.market,
    strategyType: seed.strategyType,
    q: seed.q,
  });
  return results.slice(0, limit);
}

// ---------------------------------------------------------------------------
// Helper: findSimilarSkills
// ---------------------------------------------------------------------------

export async function findSimilarSkills(
  seed: SearchSeed,
  limit = 5,
): Promise<ScoredSkill[]> {
  const results = await fetchSkills({
    market: seed.market,
    strategyType: seed.strategyType,
    q: seed.q,
  });
  return results.slice(0, limit);
}

// ---------------------------------------------------------------------------
// Helper: findPastFailures
// Failures = actions where review.score <= 4 OR review.thesisCorrect === false
// Unreviewed actions are excluded.
// ---------------------------------------------------------------------------

export async function findPastFailures(
  seed: SearchSeed,
  limit = 10,
): Promise<ScoredAction[]> {
  const where: Record<string, unknown> = {
    review: {
      isNot: null,
    },
    OR: [
      { review: { is: { score: { lte: 4 } } } },
      { review: { is: { thesisCorrect: false } } },
    ],
  };

  if (seed.market) where.market = seed.market;
  if (seed.strategyType) where.strategyType = seed.strategyType;

  const rows = await prisma.investmentAction.findMany({
    where,
    include: { asset: true, tags: true, review: true },
    orderBy: { time: "desc" },
  });

  const tokens = tokenize(seed.q);

  const scored: ScoredAction[] = rows.map((action) => {
    let score = 0;
    if (tokens.length > 0) {
      score += keywordScore(
        tokens,
        action.asset?.name,
        action.reason,
        action.notes,
        action.marketContext,
      );
      if (seed.market && action.market === seed.market) score += 2;
      if (seed.strategyType && action.strategyType === seed.strategyType)
        score += 2;
    }
    return { action, score };
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

// ---------------------------------------------------------------------------
// Helper: findRelatedInsights — dedup context for distillation (AD-10, FR-13).
// Keyword-based now; RAG-swappable behind this stable interface (NFR-5).
// ---------------------------------------------------------------------------

export interface RelatedInsight {
  id: string;
  title: string;
  content: string;
}

export async function findRelatedInsights(
  seed: SearchSeed,
  limit = 5,
): Promise<RelatedInsight[]> {
  const allRows = await prisma.investmentInsight.findMany({
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
  // AD-21 amended (Task 6): exclude superseded versions before keyword ranking.
  const rows = filterCurrent(allRows);
  const tokens = tokenize(seed.q);
  return rows
    .map((i) => ({
      insight: i,
      score: tokens.length ? keywordScore(tokens, i.title, i.content) : 0,
    }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => ({
      id: s.insight.id,
      title: s.insight.title,
      content: s.insight.content,
    }));
}

// ---------------------------------------------------------------------------
// Helper: findRelatedPrinciples — keyword-based search for principles
// (mirrors findRelatedInsights for consistent distillation context).
// ---------------------------------------------------------------------------

export async function findRelatedPrinciples(
  seed: SearchSeed,
  limit = 5,
): Promise<{ id: string; title: string; content: string }[]> {
  const allRows = await prisma.investmentPrinciple.findMany({
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
  });
  // AD-21 amended (Task 6): exclude superseded versions before keyword ranking.
  const rows = filterCurrent(allRows);
  const tokens = tokenize(seed.q);
  return rows
    .map((p) => ({
      p,
      score: tokens.length ? keywordScore(tokens, p.title, p.content) : 0,
    }))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((s) => ({ id: s.p.id, title: s.p.title, content: s.p.content }));
}
