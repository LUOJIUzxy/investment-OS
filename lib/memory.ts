/**
 * lib/memory.ts — Agent memory loop (Phase 1 / Phase 4).
 * Graph-augmented retrieval of the user's existing knowledge to inject into
 * the /discuss coach prompt. Stable interface — RAG-swappable later (NFR-5).
 */
import { prisma } from "@/lib/storage/prisma";
import { expandKnowledgeGraph } from "@/lib/knowledgeGraph";
import { filterCurrent } from "@/lib/storage/versioning";
import { getEmbeddingProvider } from "@/lib/ai/embeddings";
import {
  getAllEmbeddings,
  cosineSimilarity,
} from "@/lib/storage/nodeEmbeddings";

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

// ---------------------------------------------------------------------------
// Graph-augmented retrieval helpers (AD-21)
// ---------------------------------------------------------------------------

type Deprecatable = { deprecatedAt?: Date | null; status?: string | null };
function isDeprecated(row: Deprecatable): boolean {
  return row.status === "DEPRECATED" || row.deprecatedAt != null;
}

/** Narrow interface covering only the fields read during graph retrieval. */
interface KnowledgeRow {
  id: string;
  title?: string | null;
  content?: string | null;
  name?: string | null;
  scenario?: string | null;
  executionRule?: string | null;
  key?: string | null;
  description?: string | null;
  confidenceScore?: number | null;
  updatedAt: Date;
  status?: string | null;
  deprecatedAt?: Date | null;
}

interface GraphRanked {
  insights: Awaited<ReturnType<typeof prisma.investmentInsight.findMany>>;
  principles: Awaited<ReturnType<typeof prisma.investmentPrinciple.findMany>>;
  skills: Awaited<ReturnType<typeof prisma.investmentSkill.findMany>>;
  mistakePatterns: Awaited<ReturnType<typeof prisma.mistakePattern.findMany>>;
}

/**
 * Graph-augmented knowledge retrieval (AD-21): keyword-seed → BFS-expand →
 * hydrate (in-memory) → exclude deprecated → rank (seed, hops, edge weight,
 * confidenceScore, recency) → cap per type. Returns ranked Prisma rows per type.
 */
export async function graphAugmentedKnowledge(input: {
  latestUserMessage: string;
  limit?: number;
  maxDepth?: number;
}): Promise<GraphRanked> {
  const limit = input.limit ?? 3;
  const maxDepth = input.maxDepth ?? 2;
  const tokens = tokenize(input.latestUserMessage);
  const order = [{ updatedAt: "desc" as const }, { id: "desc" as const }];

  const [allPrinciples, allInsights, allSkills, patterns] = await Promise.all([
    prisma.investmentPrinciple.findMany({ orderBy: order }),
    prisma.investmentInsight.findMany({ orderBy: order }),
    prisma.investmentSkill.findMany({ orderBy: order }),
    prisma.mistakePattern.findMany({ orderBy: order }),
  ]);

  // AD-21 amended (Task 6): exclude superseded versions before building any
  // index or seed — so superseded rows never enter the map or ranking.
  // MistakePattern is unversioned; patterns is left unfiltered.
  const insights = filterCurrent(allInsights);
  const principles = filterCurrent(allPrinciples);
  const skills = filterCurrent(allSkills);

  // In-memory row lookups by TYPE:id (hydration is free — everything is fetched).
  const rowOf = new Map<string, { row: KnowledgeRow; type: string }>();
  for (const r of insights)
    rowOf.set(`INSIGHT:${r.id}`, { row: r, type: "INSIGHT" });
  for (const r of principles)
    rowOf.set(`PRINCIPLE:${r.id}`, { row: r, type: "PRINCIPLE" });
  for (const r of skills) rowOf.set(`SKILL:${r.id}`, { row: r, type: "SKILL" });
  for (const r of patterns)
    rowOf.set(`MISTAKE_PATTERN:${r.id}`, { row: r, type: "MISTAKE_PATTERN" });

  // 1) SEED: keyword candidates
  const seedInsights = rank(
    insights.filter((r) => !isDeprecated(r)),
    tokens,
    (i) => [i.title, i.content],
    limit,
  );
  const seedPrinciples = rank(
    principles.filter((r) => !isDeprecated(r)),
    tokens,
    (p) => [p.title, p.content],
    limit,
  );
  const seedSkills = rank(
    skills.filter((r) => !isDeprecated(r)),
    tokens,
    (s) => [s.name, s.scenario, s.executionRule],
    limit,
  );
  const seedPatterns = rank(
    patterns.filter((r) => !isDeprecated(r)),
    tokens,
    (p) => [p.name, p.description],
    limit,
  );

  const keywordRefs = [
    ...seedInsights.map((r) => ({ type: "INSIGHT", id: r.id })),
    ...seedPrinciples.map((r) => ({ type: "PRINCIPLE", id: r.id })),
    ...seedSkills.map((r) => ({ type: "SKILL", id: r.id })),
    ...seedPatterns.map((r) => ({ type: "MISTAKE_PATTERN", id: r.id })),
  ];

  // 1b) VECTOR SEED: topK by cosine similarity, unioned with keyword seeds.
  const vectorSims = new Map<string, number>(); // "TYPE:id" → cosine similarity [-1,1]
  const provider = getEmbeddingProvider();
  const queryVec = await provider
    .embed(input.latestUserMessage)
    .catch(() => null);
  if (queryVec) {
    const allEmbs = await getAllEmbeddings([
      "INSIGHT",
      "PRINCIPLE",
      "SKILL",
      "MISTAKE_PATTERN",
    ]);
    allEmbs
      .map((e) => ({ ...e, sim: cosineSimilarity(queryVec, e.vector) }))
      .sort((a, b) => b.sim - a.sim)
      .slice(0, limit * 4) // generous topK for BFS expansion
      .forEach((e) => vectorSims.set(`${e.nodeType}:${e.nodeId}`, e.sim));
  }

  const keywordKeys = new Set(keywordRefs.map((r) => `${r.type}:${r.id}`));
  const vectorOnlyRefs = [...vectorSims.keys()]
    .filter((k) => !keywordKeys.has(k))
    .map((k) => {
      const colon = k.indexOf(":");
      return { type: k.slice(0, colon), id: k.slice(colon + 1) };
    });

  const seedRefs = [...keywordRefs, ...vectorOnlyRefs];
  // 2) EXPAND via BFS.
  const reached = await expandKnowledgeGraph(seedRefs, { maxDepth });

  // 3) Build candidates: seeds (hops 0) + reached (hops ≥ 1), grouped by type.
  interface Cand {
    type: string;
    id: string;
    isSeed: boolean;
    hops: number;
    edgeWeight: number;
  }
  const cands = new Map<string, Cand>();
  for (const s of seedRefs)
    cands.set(`${s.type}:${s.id}`, {
      ...s,
      isSeed: true,
      hops: 0,
      edgeWeight: 1,
    });
  for (const r of reached) {
    const k = `${r.type}:${r.id}`;
    if (!cands.has(k))
      cands.set(k, {
        type: r.type,
        id: r.id,
        isSeed: false,
        hops: r.hops,
        edgeWeight: r.edgeWeight,
      });
  }

  // 4) Hydrate + drop deprecated + rank per type + cap.
  function pickType(type: string): KnowledgeRow[] {
    const list = [...cands.values()].filter((c) => c.type === type);
    const hydrated = list
      .map((c) => ({ c, entry: rowOf.get(`${type}:${c.id}`) }))
      .filter((x) => x.entry && !isDeprecated(x.entry.row));
    hydrated.sort((a, b) => {
      if (a.c.isSeed !== b.c.isSeed) return a.c.isSeed ? -1 : 1; // seeds first
      if (a.c.hops !== b.c.hops) return a.c.hops - b.c.hops; // closer first
      if (a.c.edgeWeight !== b.c.edgeWeight)
        return b.c.edgeWeight - a.c.edgeWeight; // stronger edge
      // vector similarity (higher = better) — from hybrid SEED
      const va = vectorSims.get(`${type}:${a.c.id}`) ?? 0;
      const vb = vectorSims.get(`${type}:${b.c.id}`) ?? 0;
      if (va !== vb) return vb - va;
      const ca = a.entry!.row.confidenceScore ?? -1;
      const cb = b.entry!.row.confidenceScore ?? -1;
      if (ca !== cb) return cb - ca; // higher confidence
      const ra = a.entry!.row.updatedAt.getTime();
      const rb = b.entry!.row.updatedAt.getTime();
      if (rb !== ra) return rb - ra; // more recent
      // deterministic final tie-break: without it, an all-equal tie falls back
      // to Map/DB insertion order (same flake class as listConversations).
      return a.c.id < b.c.id ? -1 : a.c.id > b.c.id ? 1 : 0;
    });
    return hydrated.slice(0, limit).map((x) => x.entry!.row);
  }

  return {
    insights: pickType("INSIGHT") as unknown as GraphRanked["insights"],
    principles: pickType("PRINCIPLE") as unknown as GraphRanked["principles"],
    skills: pickType("SKILL") as unknown as GraphRanked["skills"],
    mistakePatterns: pickType(
      "MISTAKE_PATTERN",
    ) as unknown as GraphRanked["mistakePatterns"],
  };
}

export async function retrieveRelevantMemory(input: {
  conversationId?: string;
  latestUserMessage: string;
  limit?: number;
}): Promise<RelevantMemoryContext> {
  const g = await graphAugmentedKnowledge({
    latestUserMessage: input.latestUserMessage,
    limit: input.limit,
  });
  return {
    principles: g.principles.map((p) => ({
      id: p.id,
      title: p.title,
      content: p.content,
    })),
    insights: g.insights.map((i) => ({
      id: i.id,
      title: i.title,
      content: i.content,
    })),
    skills: g.skills.map((s) => ({
      id: s.id,
      name: s.name,
      scenario: s.scenario,
      executionRule: s.executionRule,
    })),
    mistakePatterns: g.mistakePatterns.map((p) => ({
      id: p.id,
      key: p.key,
      name: p.name,
      description: p.description,
    })),
  };
}
