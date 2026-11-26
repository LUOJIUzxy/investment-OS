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
// Knowledge distillation contract (AD-11) — the SINGLE shared shape returned by
// BOTH providers and consumed by the distill API + review UI. Each *Draft
// carries (at least) the target entity's input-Zod fields so an accepted draft
// validates without remapping.
// ---------------------------------------------------------------------------

export interface InsightDraft {
  title: string;
  content: string;
  source?: string; // defaults to "CONVERSATION" at accept time
  confidence?: number;
  tags?: string[];
  /** A quote from the investor that supports this insight (see verifyProposal.ts). */
  evidence?: string;
}
export interface SkillDraftCandidate {
  name: string;
  market?: string;
  strategyType?: string;
  scenario?: string;
  executionRule?: string;
  riskWarning?: string;
  invalidationCondition?: string;
  confidence?: number;
}
export interface JournalDraft {
  title: string;
  marketView?: string;
  macroThoughts?: string;
  sectorThoughts?: string;
  mistakesThisWeek?: string;
  lessonsThisWeek?: string;
  newIdeas?: string;
}
export interface MistakePatternDraft {
  key: string;
  name: string;
  description: string;
  severity: "LOW" | "MEDIUM" | "HIGH";
}
export interface ActionDraft {
  assetName?: string;
  market?: string;
  actionType?: string;
  strategyType?: string;
  time?: string;
  reason?: string;
  [key: string]: unknown;
}
export interface ReviewDraft {
  actionId?: string;
  score?: number;
  lesson?: string;
  whatWentWrong?: string;
  [key: string]: unknown;
}
export interface LinkSuggestion {
  sourceType: string;
  sourceId: string;
  targetType: string;
  targetId: string;
  reason: string;
  relationType?: string;
  confidenceScore?: number;
}
export interface UpdateSuggestion {
  targetType: "INSIGHT" | "SKILL" | "PRINCIPLE" | "MISTAKE_PATTERN";
  targetId: string;
  updateType: "APPEND" | "REVISE" | "DEPRECATE" | "CONFIRM";
  proposedChange: string;
  reason: string;
  targetTitle?: string;
  confidenceScore?: number;
  /** A quote from the investor that supports this update (see verifyProposal.ts). */
  evidence?: string;
}

export interface KnowledgeDistillationResult {
  conversationSummary: string;
  insights: InsightDraft[];
  skills: SkillDraftCandidate[];
  journals: JournalDraft[];
  mistakePatterns: MistakePatternDraft[];
  actions: ActionDraft[];
  reviews: ReviewDraft[];
  suggestedLinks: LinkSuggestion[];
  updatesToExistingKnowledge: UpdateSuggestion[];
}

export const DistillResultSchema = z.object({
  conversationSummary: z.string(),
  insights: z.array(
    z.object({
      title: z.string(),
      content: z.string(),
      source: z.string().optional(),
      confidence: z.number().int().min(1).max(5).optional(),
      tags: z.array(z.string()).optional(),
      evidence: z.string().optional(),
    }),
  ),
  skills: z.array(
    z.object({
      name: z.string(),
      market: z.string().optional(),
      strategyType: z.string().optional(),
      scenario: z.string().optional(),
      executionRule: z.string().optional(),
      riskWarning: z.string().optional(),
      invalidationCondition: z.string().optional(),
      confidence: z.number().int().min(1).max(5).optional(),
    }),
  ),
  journals: z.array(
    z.object({
      title: z.string(),
      marketView: z.string().optional(),
      macroThoughts: z.string().optional(),
      sectorThoughts: z.string().optional(),
      mistakesThisWeek: z.string().optional(),
      lessonsThisWeek: z.string().optional(),
      newIdeas: z.string().optional(),
    }),
  ),
  mistakePatterns: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      description: z.string(),
      severity: z.enum(["LOW", "MEDIUM", "HIGH"]),
    }),
  ),
  actions: z.array(z.object({}).passthrough()),
  reviews: z.array(z.object({}).passthrough()),
  suggestedLinks: z.array(
    z.object({
      sourceType: z.string(),
      sourceId: z.string(),
      targetType: z.string(),
      targetId: z.string(),
      reason: z.string(),
      relationType: z.string().optional(),
      confidenceScore: z.number().int().min(0).max(100).optional(),
    }),
  ),
  updatesToExistingKnowledge: z.array(
    z.object({
      targetType: z.enum(["INSIGHT", "SKILL", "PRINCIPLE", "MISTAKE_PATTERN"]),
      targetId: z.string(),
      updateType: z.enum(["APPEND", "REVISE", "DEPRECATE", "CONFIRM"]),
      proposedChange: z.string(),
      reason: z.string(),
      targetTitle: z.string().optional(),
      confidenceScore: z.number().int().min(0).max(100).optional(),
      evidence: z.string().optional(),
    }),
  ),
});

export interface ConversationForAI {
  id?: string;
  title?: string | null;
  messages: { role: string; content: string }[];
}
export interface DistillContext {
  relatedInsights: { id: string; title: string; content: string }[];
  relatedPrinciples?: { id: string; title: string; content: string }[];
  relatedActions?: ScoredAction[];
  relatedReviews?: { id: string; [key: string]: unknown }[];
  relatedSkills?: ScoredSkill[];
  relatedPatterns?: { id: string; key: string; name: string }[];
}

/**
 * Max most-recent messages a single distillation call considers (AD-10). Single
 * owner — imported by both the provider and the distill route so they cannot
 * diverge. Longer threads are truncated to this window (truncation surfaced to
 * the user, never silent).
 */
export const DISTILL_MESSAGE_WINDOW = 40;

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

  distillConversation(
    conversation: ConversationForAI,
    existingContext: DistillContext,
  ): Promise<KnowledgeDistillationResult>;
}
