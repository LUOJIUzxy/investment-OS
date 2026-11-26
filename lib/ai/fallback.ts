import type {
  ActionInputT,
  ReviewInputT,
  SkillDraftT,
  DecisionInputT,
  DecisionReport,
} from "@/lib/types";
import type {
  AIProvider,
  ActionForAI,
  DecisionContext,
  JournalForAI,
  ReviewForAI,
  ConversationForAI,
  DistillContext,
  KnowledgeDistillationResult,
  InsightDraft,
  UpdateSuggestion,
} from "./provider";
import { DistillResultSchema } from "./provider";

/**
 * FallbackProvider — deterministic, no network, always works.
 * Used when no API key is set, or as a safety net when Anthropic calls fail.
 */
export class FallbackProvider implements AIProvider {
  // -------------------------------------------------------------------------
  // completeRecord
  // -------------------------------------------------------------------------
  async completeRecord(
    input: Partial<ActionInputT>,
  ): Promise<{ followUpQuestions: string[]; summary: string }> {
    const questions: string[] = [];

    if (!input.reason) {
      questions.push("What is your reason for making this move?");
    }
    if (!input.emotionalState) {
      questions.push("How are you feeling right now (calm, excited, anxious)?");
    }
    if (!input.stopLoss) {
      questions.push(
        "What is your stop-loss level or invalidation condition for this trade?",
      );
    }
    if (!input.expectedOutcome) {
      questions.push("What outcome do you expect from this action?");
    }
    if (!input.takeProfit) {
      questions.push("Where will you take profit or exit this position?");
    }
    if (input.confidence == null) {
      questions.push(
        "How confident are you in this decision? (1 = low, 5 = high)",
      );
    }
    if (!input.positionSize) {
      questions.push(
        "What percentage of your portfolio will this position represent?",
      );
    }

    const actionType = input.actionType ?? "Action";
    const assetName = input.assetName ?? "unknown asset";
    const market = input.market ?? "unknown market";
    const strategy = input.strategyType ?? "unknown strategy";
    const summary = `${actionType} ${assetName} (${market}, ${strategy})`;

    return { followUpQuestions: questions, summary };
  }

  // -------------------------------------------------------------------------
  // reviewAction
  // -------------------------------------------------------------------------
  async reviewAction(
    action: ActionForAI,
    review: ReviewInputT,
  ): Promise<{
    mismatches: string[];
    insights: string[];
    suggestedLesson: string;
  }> {
    const mismatches: string[] = [];

    if (review.thesisCorrect === false) {
      mismatches.push("Thesis did not hold.");
    }
    if (action.expectedOutcome && review.score != null && review.score <= 4) {
      mismatches.push("Outcome fell short of expectation.");
    }
    if (
      action.confidence != null &&
      action.confidence >= 4 &&
      review.score != null &&
      review.score <= 4
    ) {
      mismatches.push(
        "High confidence but poor result — possible overconfidence.",
      );
    }
    if (!action.stopLoss) {
      mismatches.push("No stop-loss was defined before entry.");
    }

    const insights: string[] = [];
    if (review.whatWentWrong) insights.push(review.whatWentWrong);
    if (review.whatWentRight) insights.push(review.whatWentRight);
    if (review.externalFactors) insights.push(review.externalFactors);
    if (review.behavioralMistakes) insights.push(review.behavioralMistakes);

    let suggestedLesson = review.lesson ?? "";
    if (!suggestedLesson && mismatches.length > 0) {
      suggestedLesson = `Next time: address the following before entering — ${mismatches[0].toLowerCase()}`;
    }
    if (!suggestedLesson) {
      suggestedLesson =
        "Document your thesis and invalidation criteria before every trade.";
    }

    return { mismatches, insights, suggestedLesson };
  }

  // -------------------------------------------------------------------------
  // extractSkill
  // -------------------------------------------------------------------------
  async extractSkill(
    action: ActionForAI,
    review: ReviewInputT | null,
  ): Promise<SkillDraftT & { evolutionNotes?: string }> {
    const market = (action.market as SkillDraftT["market"]) ?? "OTHER";
    const strategyType =
      (action.strategyType as SkillDraftT["strategyType"]) ?? "OTHER";
    const assetName = action.assetName ?? "unknown";

    // Build a specific, non-generic name
    const contextHint = action.marketContext
      ? `: ${action.marketContext.slice(0, 40)}`
      : "";
    const emotionHint = action.emotionalState
      ? ` (${action.emotionalState} state)`
      : "";
    const name = `${market} ${strategyType} entry discipline${contextHint}${emotionHint}`;

    const scenario =
      action.marketContext ??
      `${strategyType} setup in ${market} for ${assetName}`;

    const triggerConditions =
      [
        action.emotionalState
          ? `Emotional state: ${action.emotionalState}`
          : null,
        action.marketContext ? `Market context: ${action.marketContext}` : null,
      ]
        .filter(Boolean)
        .join("; ") || "High-momentum or sentiment-driven market environment";

    const negativeExample =
      review?.whatWentWrong ??
      `Entered ${assetName} without a pre-defined stop-loss or invalidation condition.`;

    const executionRule =
      review?.lesson ??
      `Only allow a trial position of max 1% of portfolio unless a stop-loss is pre-defined, exit criteria are written down, and emotional state is calm.`;

    const riskWarning =
      action.emotionalState &&
      /fomo|revenge|panic|greed|excited/i.test(action.emotionalState)
        ? `Elevated emotional state (${action.emotionalState}) detected at entry — high risk of impulsive decision-making.`
        : `${strategyType} in ${market} carries sentiment-driven reversal risk.`;

    const invalidationCondition = `If the market structure changes fundamentally or the original thesis is proven wrong, retire this skill pattern.`;

    return {
      name,
      market,
      strategyType,
      scenario,
      triggerConditions,
      negativeExample,
      executionRule,
      riskWarning,
      invalidationCondition,
      evolutionNotes: `Track outcomes over at least 5 similar setups before adjusting the execution rule.`,
    };
  }

  // -------------------------------------------------------------------------
  // decisionCheck
  // -------------------------------------------------------------------------
  async decisionCheck(
    input: DecisionInputT,
    context: DecisionContext,
  ): Promise<DecisionReport> {
    // 1. Determine missing assumptions
    const missingAssumptions: string[] = [];
    if (!input.thesis) missingAssumptions.push("thesis");
    if (!input.stopLoss) missingAssumptions.push("stopLoss");
    if (!input.invalidation) missingAssumptions.push("invalidation");
    if (!input.exitPlan) missingAssumptions.push("exitPlan");
    if (!input.positionSize) missingAssumptions.push("positionSize");

    // 2. Check emotional flags
    const emotionalFlag =
      input.emotionalState != null &&
      /fomo|revenge|panic|greed|excited/i.test(input.emotionalState);

    // 3. Risk flags
    const riskFlags: string[] = [];
    if (emotionalFlag) {
      riskFlags.push(
        `Emotional state "${input.emotionalState}" detected — high risk of impulsive action.`,
      );
    }
    if (context.pastFailures.length > 0) {
      riskFlags.push(
        `${context.pastFailures.length} past failure pattern(s) matched.`,
      );
    }
    if (!input.stopLoss) {
      riskFlags.push("No stop-loss defined.");
    }

    // 4. Traffic light
    let trafficLight: DecisionReport["trafficLight"];
    if (context.pastFailures.length > 0 || (emotionalFlag && !input.stopLoss)) {
      trafficLight = "RED";
    } else if (missingAssumptions.length > 0) {
      trafficLight = "YELLOW";
    } else {
      trafficLight = "GREEN";
    }

    // 5. Rationality score: 10 - 1.5*missing - 2*emotionalFlags, clamped 1..10
    const emotionalCount = emotionalFlag ? 1 : 0;
    const rawScore = 10 - 1.5 * missingAssumptions.length - 2 * emotionalCount;
    const rationalityScore = Math.min(10, Math.max(1, Math.round(rawScore)));

    // 6. Classification
    let classification: DecisionReport["classification"];
    if (emotionalFlag) {
      classification = "EMOTIONAL";
    } else if (missingAssumptions.length === 0) {
      classification = "PLANNED";
    } else {
      classification = "UNCLEAR";
    }

    // 7. Recommendation
    let recommendation: DecisionReport["recommendation"];
    if (trafficLight === "RED") {
      recommendation = input.positionSize
        ? "REDUCE_POSITION"
        : "AVOID_IMPULSIVE_ACTION";
    } else if (trafficLight === "YELLOW") {
      recommendation = missingAssumptions.includes("thesis")
        ? "CLARIFY_THESIS"
        : "WAIT";
    } else {
      recommendation = "PROCEED_WITH_PLAN";
    }

    // 8. Suggested questions from missing assumptions
    const questionMap: Record<string, string> = {
      thesis:
        "What is your core investment thesis — and what would prove it wrong?",
      stopLoss: "What is your maximum acceptable loss, and where is your stop?",
      invalidation: "Under what conditions would you abandon this position?",
      exitPlan:
        "How and when do you plan to exit — what are your exit criteria?",
      positionSize:
        "How large will this position be relative to your total portfolio?",
    };
    const suggestedQuestions = missingAssumptions.map(
      (k) => questionMap[k] ?? `What is your ${k}?`,
    );

    // 9. IDs from context
    const matchedPatternIds = context.pastFailures
      .map((f) => f.action?.id)
      .filter((id): id is string => !!id);
    const similarCaseIds = context.similarActions
      .map((a) => a.action?.id)
      .filter((id): id is string => !!id);
    const relevantSkillIds = context.relevantSkills
      .map((s) => s.skill?.id)
      .filter((id): id is string => !!id);

    // 10. Summary
    const asset = input.assetName ? `${input.assetName} ` : "";
    const summary = [
      `${asset}${input.market} ${input.strategyType} decision — ${trafficLight}.`,
      missingAssumptions.length > 0
        ? `Missing: ${missingAssumptions.join(", ")}.`
        : "All key assumptions are present.",
      emotionalFlag
        ? `Emotional flag: "${input.emotionalState}" — proceed with caution.`
        : "",
    ]
      .filter(Boolean)
      .join(" ");

    return {
      summary,
      similarCaseIds,
      relevantSkillIds,
      matchedPatternIds,
      riskFlags,
      missingAssumptions,
      suggestedQuestions,
      rationalityScore,
      classification,
      trafficLight,
      recommendation,
    };
  }

  // -------------------------------------------------------------------------
  // suggestPatterns — deterministic fallback returns empty array (no AI)
  // -------------------------------------------------------------------------
  async suggestPatterns(
    _cases: { action: ActionForAI; review: ReviewForAI }[],
  ): Promise<
    {
      key: string;
      name: string;
      description: string;
      severity: "LOW" | "MEDIUM" | "HIGH";
      relatedActionIds: string[];
    }[]
  > {
    return [];
  }

  // -------------------------------------------------------------------------
  // summarizeJournal
  // -------------------------------------------------------------------------
  async summarizeJournal(
    entry: JournalForAI,
  ): Promise<{ themes: string[]; linkedSkillSuggestions: string[] }> {
    // Derive themes from non-empty observation fields (marketView, macroThoughts,
    // sectorThoughts, newIdeas). Truncate to a short phrase and cap at 5.
    const observationFields: Array<string | null | undefined> = [
      entry.marketView,
      entry.macroThoughts,
      entry.sectorThoughts,
      entry.newIdeas,
    ];

    const rawThemes: string[] = [];
    for (const field of observationFields) {
      if (!field?.trim()) continue;
      // Take the first sentence or first 60 chars as a concise phrase.
      const firstSentence = field.split(/[.!?]/)[0]?.trim() ?? "";
      const phrase =
        firstSentence.length > 60
          ? firstSentence.slice(0, 57) + "..."
          : firstSentence;
      if (phrase) rawThemes.push(phrase);
    }

    // Deduplicate (case-insensitive) and cap at 5.
    const seen = new Set<string>();
    const themes: string[] = [];
    for (const t of rawThemes) {
      const key = t.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        themes.push(t);
      }
      if (themes.length >= 5) break;
    }

    // Derive linkedSkillSuggestions from mistakes and lessons, phrased as
    // specific, calm skill-building disciplines. Never generic platitudes.
    const linkedSkillSuggestions: string[] = [];

    if (entry.mistakesThisWeek?.trim()) {
      const mistake = entry.mistakesThisWeek.trim();
      linkedSkillSuggestions.push(
        `Build a pre-entry checklist to prevent: ${mistake}`,
      );
    }

    if (entry.lessonsThisWeek?.trim()) {
      const lesson = entry.lessonsThisWeek.trim();
      linkedSkillSuggestions.push(`Codify as an execution rule: ${lesson}`);
    }

    return { themes, linkedSkillSuggestions };
  }

  // -------------------------------------------------------------------------
  // distillConversation — deterministic, offline (AD-11). Conservative: only
  // substantive user reflections become Insight candidates; everything else is
  // empty (those need an LLM — Story 3.2). Never fabricates advice. Dedups
  // against existing insights. Always passes DistillResultSchema.
  // -------------------------------------------------------------------------
  async distillConversation(
    conversation: ConversationForAI,
    existingContext: DistillContext,
  ): Promise<KnowledgeDistillationResult> {
    const userMessages = conversation.messages
      .filter((m) => m.role === "USER")
      .map((m) => m.content.trim())
      .filter(Boolean);

    const conversationSummary = userMessages.length
      ? truncate(userMessages[0], 140)
      : "No substantial content to distill yet.";

    const NEAR_DUP_TOKENS = 3; // shared distinct tokens ⇒ treat as the same idea

    const insights: InsightDraft[] = [];
    const updates: UpdateSuggestion[] = [];
    for (const message of userMessages) {
      if (message.length < 80) continue; // substance only (FR-15)
      const msgTokens = tokenizeText(message);
      const match = existingContext.relatedInsights.find(
        (i) =>
          overlapCount(msgTokens, `${i.title} ${i.content}`) >= NEAR_DUP_TOKENS,
      );
      if (match) {
        // Near-duplicate of an existing insight → propose folding it in (AD-18 MERGE-as-dedup),
        // rather than creating a duplicate object.
        if (!updates.some((u) => u.targetId === match.id)) {
          updates.push({
            targetType: "INSIGHT",
            targetId: match.id,
            targetTitle: match.title,
            updateType: "APPEND",
            proposedChange: message,
            reason:
              "New reflection closely matches this existing insight; fold it in rather than duplicate.",
            confidenceScore: 55, // deterministic mid-confidence for a keyword-overlap match
            evidence: message,
          });
        }
        continue;
      }
      const title = firstSentence(message);
      const key = titleKey(title);
      if (insights.some((i) => titleKey(i.title) === key)) continue;
      insights.push({
        title,
        content: message,
        source: "CONVERSATION",
        evidence: message,
      });
      if (insights.length >= 3) break;
    }

    const result: KnowledgeDistillationResult = {
      conversationSummary,
      insights,
      skills: [],
      journals: [],
      mistakePatterns: [],
      actions: [],
      reviews: [],
      suggestedLinks: [],
      updatesToExistingKnowledge: updates,
    };
    // Guarantee the shared contract holds.
    DistillResultSchema.parse(result);
    return result;
  }
}

/** Trim to a length, adding an ellipsis if cut. */
function truncate(s: string, max: number): string {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** First sentence of a message, capped at a word boundary (~70 chars). */
function firstSentence(s: string): string {
  const sentence = s.trim().split(/(?<=[.!?])\s/)[0] ?? s.trim();
  const capped = sentence.replace(/\s+/g, " ");
  if (capped.length <= 70) return capped;
  const slice = capped.slice(0, 70);
  const lastSpace = slice.lastIndexOf(" ");
  return `${slice.slice(0, lastSpace > 40 ? lastSpace : 70).trim()}…`;
}

/** Normalized prefix used to detect near-duplicate insight titles. */
function titleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40);
}

/** Lowercase content tokens (len > 2), for near-duplicate overlap scoring. */
function tokenizeText(s: string): string[] {
  return s
    .toLowerCase()
    .split(/\W+/)
    .filter((t) => t.length > 2);
}
/** Count of shared distinct tokens between a token list and a text. */
function overlapCount(tokens: string[], text: string): number {
  const hay = new Set(tokenizeText(text));
  const seen = new Set<string>();
  let n = 0;
  for (const t of tokens) {
    if (!seen.has(t) && hay.has(t)) {
      n++;
      seen.add(t);
    }
  }
  return n;
}
