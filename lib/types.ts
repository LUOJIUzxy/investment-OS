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

export const JournalInput = z.object({
  title: z.string().min(1),
  date: z.string().datetime(),
  marketView: z.string().optional(),
  macroThoughts: z.string().optional(),
  sectorThoughts: z.string().optional(),
  mistakesThisWeek: z.string().optional(),
  lessonsThisWeek: z.string().optional(),
  newIdeas: z.string().optional(),
  tags: z.array(z.string()).optional(),
});
export type JournalInputT = z.infer<typeof JournalInput>;

// --- V1.1: Conversations & Insights ---

export const MESSAGE_ROLES = ["USER", "ASSISTANT", "SYSTEM"] as const;
export const INSIGHT_SOURCES = [
  "CONVERSATION",
  "TRADE_REVIEW",
  "JOURNAL",
  "READING",
  "MARKET_OBSERVATION",
  "MANUAL",
] as const;
export const INSIGHT_STATUSES = [
  "DRAFT",
  "GROWING",
  "CONFIRMED",
  "DEPRECATED",
] as const;

export type MessageRole = (typeof MESSAGE_ROLES)[number];
export type InsightSource = (typeof INSIGHT_SOURCES)[number];
export type InsightStatus = (typeof INSIGHT_STATUSES)[number];

export const ConversationInput = z.object({
  title: z.string().optional(),
  summary: z.string().optional(),
  tags: z.array(z.string()).optional(),
});
export type ConversationInputT = z.infer<typeof ConversationInput>;

export const MessageInput = z.object({
  role: z.enum(MESSAGE_ROLES),
  content: z.string().min(1),
});
export type MessageInputT = z.infer<typeof MessageInput>;

export const InsightInput = z.object({
  title: z.string().min(1),
  content: z.string().min(1),
  source: z.enum(INSIGHT_SOURCES),
  status: z.enum(INSIGHT_STATUSES).default("DRAFT"),
  confidence: z.number().int().min(1).max(5).optional(),
  confidenceScore: z.number().int().min(0).max(100).optional(),
  confidenceReason: z.string().optional(),
  deprecatedAt: z.coerce.date().optional(),
  deprecatedReason: z.string().optional(),
  tags: z.array(z.string()).optional(),
  relatedActionIds: z.array(z.string()).optional(),
  relatedReviewIds: z.array(z.string()).optional(),
  relatedJournalIds: z.array(z.string()).optional(),
  relatedSkillIds: z.array(z.string()).optional(),
  relatedInsightIds: z.array(z.string()).optional(),
  relatedConversationIds: z.array(z.string()).optional(),
});
export type InsightInputT = z.infer<typeof InsightInput>;

// --- V1.2: InvestmentPrinciple ---

export const PRINCIPLE_STATUSES = [
  "DRAFT",
  "GROWING",
  "CONFIRMED",
  "DEPRECATED",
] as const;
export type PrincipleStatus = (typeof PRINCIPLE_STATUSES)[number];

export const PrincipleInput = z.object({
  title: z.string().min(1),
  content: z.string().min(1),
  status: z.enum(PRINCIPLE_STATUSES).default("DRAFT"),
  confidenceScore: z.number().int().min(0).max(100).optional(),
  confidenceReason: z.string().optional(),
  deprecatedAt: z.coerce.date().optional(),
  deprecatedReason: z.string().optional(),
  relatedInsightIds: z.array(z.string()).optional(),
  relatedSkillIds: z.array(z.string()).optional(),
});
export type PrincipleInputT = z.infer<typeof PrincipleInput>;

// --- V1.2 Phase 2: KnowledgeLink ---

export const KNOWLEDGE_OBJECT_TYPES = [
  "CONVERSATION",
  "CONVERSATION_MESSAGE",
  "ACTION",
  "REVIEW",
  "JOURNAL",
  "INSIGHT",
  "PRINCIPLE",
  "SKILL",
  "MISTAKE_PATTERN",
  "DECISION_CHECK",
] as const;
export type KnowledgeObjectType = (typeof KNOWLEDGE_OBJECT_TYPES)[number];

export const KNOWLEDGE_RELATION_TYPES = [
  "PRODUCED",
  "SUPPORTS",
  "CONTRADICTS",
  "IMPLEMENTS",
  "VIOLATES",
  "CONFIRMS",
  "UPDATES",
  "SUPERSEDES",
  "DEPRECATES",
  "RELATED_TO",
  "DERIVED_FROM",
  "MENTIONS",
] as const;
export type KnowledgeRelationType = (typeof KNOWLEDGE_RELATION_TYPES)[number];

/** Legal `"SOURCE RELATION TARGET"` triples for SEMANTIC relations. RELATED_TO
 * is the allow-list-exempt catch-all and is NOT listed here. Extend this const
 * to add edges — no schema change needed. */
export const LEGAL_EDGES = [
  "CONVERSATION PRODUCED INSIGHT",
  "INSIGHT SUPPORTS PRINCIPLE",
  "SKILL IMPLEMENTS PRINCIPLE",
  "ACTION VIOLATES SKILL",
  "REVIEW CONFIRMS MISTAKE_PATTERN",
  // Phase 3 provenance (AD-20): a distilled conversation updates/confirms/deprecates a knowledge node
  "CONVERSATION UPDATES INSIGHT",
  "CONVERSATION UPDATES PRINCIPLE",
  "CONVERSATION UPDATES SKILL",
  "CONVERSATION UPDATES MISTAKE_PATTERN",
  "CONVERSATION CONFIRMS INSIGHT",
  "CONVERSATION CONFIRMS PRINCIPLE",
  "CONVERSATION CONFIRMS SKILL",
  "CONVERSATION CONFIRMS MISTAKE_PATTERN",
  "CONVERSATION DEPRECATES INSIGHT",
  "CONVERSATION DEPRECATES PRINCIPLE",
  "CONVERSATION DEPRECATES SKILL",
  "CONVERSATION DEPRECATES MISTAKE_PATTERN",
] as const;

export const KnowledgeLinkInput = z.object({
  sourceType: z.enum(KNOWLEDGE_OBJECT_TYPES),
  sourceId: z.string().min(1),
  targetType: z.enum(KNOWLEDGE_OBJECT_TYPES),
  targetId: z.string().min(1),
  relationType: z.enum(KNOWLEDGE_RELATION_TYPES),
  reason: z.string().optional(),
  confidenceScore: z.number().int().min(0).max(100).optional(),
});
export type KnowledgeLinkInputT = z.infer<typeof KnowledgeLinkInput>;

export const KnowledgeUpdateInput = z.object({
  targetType: z.enum(["INSIGHT", "PRINCIPLE", "SKILL", "MISTAKE_PATTERN"]),
  targetId: z.string().min(1),
  updateType: z.enum(["APPEND", "REVISE", "CONFIRM", "DEPRECATE"]),
  proposedChange: z.string().min(1),
  reason: z.string().optional(),
  confidenceScore: z.number().int().min(0).max(100).optional(),
  conversationId: z.string().min(1), // provenance edge source
});
export type KnowledgeUpdateInputT = z.infer<typeof KnowledgeUpdateInput>;
