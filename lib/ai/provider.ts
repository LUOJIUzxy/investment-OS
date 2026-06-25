import { z } from "zod";
import type {
  ActionInputT,
  ReviewInputT,
  SkillDraftT,
  DecisionInputT,
  DecisionReport,
} from "@/lib/types";
import {
  MARKETS,
  STRATEGY_TYPES,
  CLASSIFICATIONS,
  RECOMMENDATIONS,
  TRAFFIC_LIGHTS,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Local minimal interfaces to avoid import cycles with Task 6 search module.
// These are re-exported for search to reference.
// ---------------------------------------------------------------------------

export interface ActionForAI {
  id?: string;
  assetName?: string | null;
  market?: string;
  actionType?: string;
  strategyType?: string;
  reason?: string | null;
  emotionalState?: string | null;
  expectedOutcome?: string | null;
  stopLoss?: string | null;
  confidence?: number | null;
  positionSize?: string | null;
  thesis?: string;
  invalidation?: string;
  exitPlan?: string;
  marketContext?: string | null;
  [key: string]: unknown;
}

export interface ScoredAction {
  action: ActionForAI;
  score: number;
}

export interface ScoredSkill {
  skill: {
    id: string;
    name: string;
    market?: string;
    strategyType?: string;
  };
  score: number;
}

export interface DecisionContext {
  similarActions: ScoredAction[];
  relevantSkills: ScoredSkill[];
  pastFailures: ScoredAction[];
}

// ---------------------------------------------------------------------------
// JournalForAI — minimal journal fields passed to AI (mirrors Prisma nullable columns)
// ---------------------------------------------------------------------------

export interface JournalForAI {
  title: string;
  marketView?: string | null;
  macroThoughts?: string | null;
  sectorThoughts?: string | null;
  mistakesThisWeek?: string | null;
  lessonsThisWeek?: string | null;
  newIdeas?: string | null;
}

// ---------------------------------------------------------------------------
// ReviewForAI — minimal review fields passed to AI for pattern suggestions
// ---------------------------------------------------------------------------

export interface ReviewForAI {
  score?: number | null;
  thesisCorrect?: boolean | null;
  whatWentWrong?: string | null;
  behavioralMistakes?: string | null;
  priceMovement?: string | null;
  lesson?: string | null;
}

// ---------------------------------------------------------------------------
// PatternSuggestionsSchema — Zod validation for suggestPatterns output
// ---------------------------------------------------------------------------

export const PatternSuggestionsSchema = z.array(
  z.object({
    key: z.string().regex(/^[a-z0-9_]+$/, "key must be slug-cased"),
    name: z.string(),
    description: z.string(),
    severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
    relatedActionIds: z.array(z.string()),
  }),
);

// ---------------------------------------------------------------------------
// JournalSummarySchema — Zod validation for summarizeJournal output
// ---------------------------------------------------------------------------

export const JournalSummarySchema = z.object({
  themes: z.array(z.string()),
  linkedSkillSuggestions: z.array(z.string()),
});

// ---------------------------------------------------------------------------
// ReportSchema — Zod validation for DecisionReport
// ---------------------------------------------------------------------------

export const ReportSchema = z.object({
  summary: z.string(),
  similarCaseIds: z.array(z.string()),
  relevantSkillIds: z.array(z.string()),
  matchedPatternIds: z.array(z.string()),
  riskFlags: z.array(z.string()),
  missingAssumptions: z.array(z.string()),
  suggestedQuestions: z.array(z.string()),
  rationalityScore: z.number().int().min(1).max(10),
  classification: z.enum(CLASSIFICATIONS),
  trafficLight: z.enum(TRAFFIC_LIGHTS),
  recommendation: z.enum(RECOMMENDATIONS),
});

// ---------------------------------------------------------------------------
// AIProvider interface
// ---------------------------------------------------------------------------

export interface AIProvider {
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

  summarizeJournal(
    entry: JournalForAI,
  ): Promise<{ themes: string[]; linkedSkillSuggestions: string[] }>;

  suggestPatterns(
    cases: { action: ActionForAI; review: ReviewForAI }[],
  ): Promise<
    {
      key: string;
      name: string;
      description: string;
      severity: "LOW" | "MEDIUM" | "HIGH";
      relatedActionIds: string[];
    }[]
  >;
}
