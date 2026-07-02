import { prisma } from "@/lib/storage/prisma";
import { STRATEGY_TYPES } from "@/lib/types";
import type { StrategyType } from "@/lib/types";
import type { TrafficLightValue } from "@/app/components/TrafficLight";

export interface LatestInsight {
  id: string;
  title: string;
  status: string;
  confidence: number | null;
  source: string;
  relatedSkillCount: number;
  updatedAt: Date;
}

export interface StrategyPerf {
  strategy: StrategyType;
  reviewedCases: number;
  thesisAccuracy: number;
  avgScore: number;
  avgConfidence: number;
}

export interface TodaysFocus {
  title: string;
  detail: string;
  light: TrafficLightValue;
}

export interface MistakePatternRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  severity: string;
  occurrenceCount: number;
  cumulativeImpact: number;
}

export interface PendingReviewAction {
  id: string;
  market: string;
  strategyType: string;
  time: Date;
  asset: { name: string; ticker: string | null };
}

export interface RecentSkill {
  id: string;
  name: string;
  market: string;
  strategyType: string;
  version: number;
  updatedAt: Date;
}

export interface DashboardData {
  counts: { actions: number; reviews: number; skills: number };
  pendingReviews: PendingReviewAction[];
  recentSkills: RecentSkill[];
  latestInsights: LatestInsight[];
  strategyPerformance: StrategyPerf[];
  topMistakes: MistakePatternRow[];
  todaysFocus: TodaysFocus | null;
}

export async function getDashboard(): Promise<DashboardData> {
  // 1. Counts
  const [actionsCount, reviewsCount, skillsCount] = await Promise.all([
    prisma.investmentAction.count(),
    prisma.investmentReview.count(),
    prisma.investmentSkill.count(),
  ]);

  // 2. Pending reviews (actions with no review), most recent first, cap 10
  const pendingReviews = await prisma.investmentAction.findMany({
    where: { review: { is: null } },
    orderBy: { time: "desc" },
    take: 10,
    select: {
      id: true,
      market: true,
      strategyType: true,
      time: true,
      asset: { select: { name: true, ticker: true } },
    },
  });

  // 3. Recent skills — exclude superseded (those that appear as a previousVersionId of another)
  const supersededResult = await prisma.investmentSkill.findMany({
    where: { previousVersionId: { not: null } },
    select: { previousVersionId: true },
  });
  const supersededIds = new Set(
    supersededResult
      .map((s) => s.previousVersionId)
      .filter((id): id is string => id !== null),
  );

  const allSkills = await prisma.investmentSkill.findMany({
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      market: true,
      strategyType: true,
      version: true,
      updatedAt: true,
    },
  });
  const recentSkills = allSkills
    .filter((s) => !supersededIds.has(s.id))
    .slice(0, 5);

  // 4. Strategy performance
  const reviewedActions = await prisma.investmentAction.findMany({
    where: { review: { isNot: null } },
    select: {
      strategyType: true,
      confidence: true,
      review: {
        select: { thesisCorrect: true, score: true },
      },
    },
  });

  const strategyPerformance: StrategyPerf[] = STRATEGY_TYPES.map((strategy) => {
    const cases = reviewedActions.filter((a) => a.strategyType === strategy);
    const reviewedCases = cases.length;
    if (reviewedCases === 0) {
      return {
        strategy,
        reviewedCases: 0,
        thesisAccuracy: 0,
        avgScore: 0,
        avgConfidence: 0,
      };
    }

    // thesisAccuracy: fraction of non-null thesisCorrect rows that are true
    const thesisCases = cases.filter(
      (a) =>
        a.review?.thesisCorrect !== null &&
        a.review?.thesisCorrect !== undefined,
    );
    const thesisAccuracy =
      thesisCases.length > 0
        ? thesisCases.filter((a) => a.review?.thesisCorrect === true).length /
          thesisCases.length
        : 0;

    // avgScore over all reviewed cases (null scores treated as excluded)
    const scoredCases = cases.filter(
      (a) => a.review?.score !== null && a.review?.score !== undefined,
    );
    const avgScore =
      scoredCases.length > 0
        ? scoredCases.reduce((sum, a) => sum + (a.review?.score ?? 0), 0) /
          scoredCases.length
        : 0;

    // avgConfidence over all reviewed cases that have a confidence value
    const confCases = cases.filter(
      (a) => a.confidence !== null && a.confidence !== undefined,
    );
    const avgConfidence =
      confCases.length > 0
        ? confCases.reduce((sum, a) => sum + (a.confidence ?? 0), 0) /
          confCases.length
        : 0;

    return { strategy, reviewedCases, thesisAccuracy, avgScore, avgConfidence };
  });

  // 5. Top mistakes (empty — pattern engine arrives in V1.5)
  const topMistakes = await prisma.mistakePattern.findMany({
    orderBy: [{ occurrenceCount: "desc" }, { cumulativeImpact: "desc" }],
    take: 5,
  });

  // 6. Today's focus
  let todaysFocus: TodaysFocus | null = null;

  if (topMistakes.length > 0) {
    const top = topMistakes[0];
    todaysFocus = {
      title: top.name,
      detail: top.description ?? "Watch for this pattern in your decisions.",
      light:
        top.severity === "HIGH"
          ? "RED"
          : top.severity === "MEDIUM"
            ? "YELLOW"
            : "GREEN",
    };
  } else {
    // Fallback: most recent review with low score (≤4) or thesisCorrect===false
    const badReview = await prisma.investmentReview.findFirst({
      where: {
        OR: [{ score: { lte: 4 } }, { thesisCorrect: false }],
      },
      orderBy: { createdAt: "desc" },
      include: { action: { include: { asset: true } } },
    });

    if (badReview) {
      const detail =
        badReview.lesson ??
        badReview.whatWentWrong ??
        "Review this trade and extract a lesson.";
      todaysFocus = {
        title: `Reminder: ${badReview.action.asset.name}`,
        detail,
        light: "YELLOW",
      };
    }
  }

  // Latest insights (FR-21) — knowledge growth surfaced on the cockpit.
  const insightRows = await prisma.investmentInsight.findMany({
    orderBy: { updatedAt: "desc" },
    take: 5,
  });
  // Count SKILL neighbors per insight via KnowledgeLink (AD-22: relatedSkillIds column dropped).
  const skillCountMap = new Map<string, number>();
  if (insightRows.length > 0) {
    const insightIds = insightRows.map((i) => i.id);
    const skillLinks = await prisma.knowledgeLink.findMany({
      where: {
        sourceType: "INSIGHT",
        sourceId: { in: insightIds },
        targetType: "SKILL",
      },
      select: { sourceId: true },
    });
    for (const link of skillLinks) {
      skillCountMap.set(
        link.sourceId,
        (skillCountMap.get(link.sourceId) ?? 0) + 1,
      );
    }
  }
  const latestInsights: LatestInsight[] = insightRows.map((i) => ({
    id: i.id,
    title: i.title,
    status: i.status,
    confidence: i.confidence,
    source: i.source,
    relatedSkillCount: skillCountMap.get(i.id) ?? 0,
    updatedAt: i.updatedAt,
  }));

  return {
    counts: {
      actions: actionsCount,
      reviews: reviewsCount,
      skills: skillsCount,
    },
    pendingReviews,
    recentSkills,
    latestInsights,
    strategyPerformance,
    topMistakes,
    todaysFocus,
  };
}
