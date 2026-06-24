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
