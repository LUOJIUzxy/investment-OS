import Anthropic from "@anthropic-ai/sdk";
import type {
  ActionInputT,
  ReviewInputT,
  SkillDraftT,
  DecisionInputT,
  DecisionReport,
} from "@/lib/types";
import { SkillDraft } from "@/lib/types";
import { SYSTEM_TONE } from "@/lib/prompts/system";
import { buildRecordPrompt } from "@/lib/prompts/record";
import { buildReviewPrompt } from "@/lib/prompts/review";
import { buildExtractSkillPrompt } from "@/lib/prompts/extractSkill";
import { buildDecisionCheckPrompt } from "@/lib/prompts/decisionCheck";
import { buildJournalPrompt } from "@/lib/prompts/journal";
import { buildPatternsPrompt } from "@/lib/prompts/patterns";
import { buildDistillPrompt } from "@/lib/prompts/distill";
import {
  ReportSchema,
  JournalSummarySchema,
  PatternSuggestionsSchema,
  DistillResultSchema,
  type AIProvider,
  type ActionForAI,
  type DecisionContext,
  type JournalForAI,
  type ReviewForAI,
  type ConversationForAI,
  type DistillContext,
  type KnowledgeDistillationResult,
} from "./provider";
import { FallbackProvider } from "./fallback";
import { traceAnthropic } from "./tracing";
import { z } from "zod";

/**
 * Parse JSON from a Claude response. Robust to surrounding prose / fences:
 *  1. direct parse
 *  2. strip a leading/trailing markdown code fence, then parse
 *  3. slice the substring between the FIRST `{` and the LAST `}`, then parse
 * Throws if all attempts fail (caller delegates to FallbackProvider).
 */
function parseJson(text: string): unknown {
  // 1. Direct parse
  try {
    return JSON.parse(text.trim());
  } catch {
    // fall through
  }

  // 2. Strip markdown fences (allow prose before the opening fence)
  const stripped = text
    .replace(/^[\s\S]*?```(?:json)?\s*/m, "")
    .replace(/```[\s\S]*$/m, "")
    .trim();
  try {
    return JSON.parse(stripped);
  } catch {
    // fall through
  }

  // 3. Slice between first `{` and last `}`
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    return JSON.parse(text.slice(first, last + 1));
  }

  throw new Error("No parseable JSON found in response");
}

export class AnthropicProvider implements AIProvider {
  private readonly model: string;
  private readonly apiKey: string;
  private _client: Anthropic | null = null;
  private fallback = new FallbackProvider();

  constructor(model = "claude-opus-4-8", apiKey?: string) {
    this.model = model;
    this.apiKey = apiKey ?? process.env.ANTHROPIC_API_KEY ?? "";
  }

  private getClient(): Anthropic {
    if (!this._client)
      this._client = traceAnthropic(new Anthropic({ apiKey: this.apiKey }));
    return this._client;
  }

  private async callClaude(
    userPrompt: string,
    maxTokens = 4096,
  ): Promise<string> {
    const response = await this.getClient().messages.create({
      model: this.model,
      max_tokens: maxTokens,
      system: SYSTEM_TONE,
      messages: [{ role: "user", content: userPrompt }],
    });
    const block = response.content.find((b) => b.type === "text");
    if (!block || block.type !== "text")
      throw new Error("No text block in response");
    return block.text;
  }

  async completeRecord(
    input: Partial<ActionInputT>,
  ): Promise<{ followUpQuestions: string[]; summary: string }> {
    const Schema = z.object({
      followUpQuestions: z.array(z.string()),
      summary: z.string(),
    });
    try {
      const text = await this.callClaude(buildRecordPrompt(input));
      const parsed = parseJson(text);
      return Schema.parse(parsed);
    } catch {
      return this.fallback.completeRecord(input);
    }
  }

  async reviewAction(
    action: ActionForAI,
    review: ReviewInputT,
  ): Promise<{
    mismatches: string[];
    insights: string[];
    suggestedLesson: string;
  }> {
    const Schema = z.object({
      mismatches: z.array(z.string()),
      insights: z.array(z.string()),
      suggestedLesson: z.string(),
    });
    try {
      const text = await this.callClaude(
        buildReviewPrompt(action as Partial<ActionInputT>, review),
      );
      const parsed = parseJson(text);
      return Schema.parse(parsed);
    } catch {
      return this.fallback.reviewAction(action, review);
    }
  }

  async extractSkill(
    action: ActionForAI,
    review: ReviewInputT | null,
  ): Promise<SkillDraftT & { evolutionNotes?: string }> {
    const Schema = SkillDraft.extend({ evolutionNotes: z.string().optional() });
    try {
      const text = await this.callClaude(
        buildExtractSkillPrompt(action as Partial<ActionInputT>, review),
      );
      const parsed = parseJson(text);
      return Schema.parse(parsed);
    } catch {
      return this.fallback.extractSkill(action, review);
    }
  }

  async decisionCheck(
    input: DecisionInputT,
    context: DecisionContext,
  ): Promise<DecisionReport> {
    try {
      const text = await this.callClaude(
        buildDecisionCheckPrompt(input, context),
      );
      const parsed = parseJson(text);
      const report = ReportSchema.parse(parsed) as DecisionReport;
      // Overwrite id arrays with deterministic values from our own search results
      // — these must not depend on the model echoing them back correctly.
      report.similarCaseIds = context.similarActions
        .map((s) => s.action?.id)
        .filter((id): id is string => !!id);
      report.relevantSkillIds = context.relevantSkills
        .map((s) => s.skill?.id)
        .filter((id): id is string => !!id);
      report.matchedPatternIds = context.pastFailures
        .map((f) => f.action?.id)
        .filter((id): id is string => !!id);
      return report;
    } catch {
      return this.fallback.decisionCheck(input, context);
    }
  }

  async suggestPatterns(
    cases: { action: ActionForAI; review: ReviewForAI }[],
  ): Promise<
    {
      key: string;
      name: string;
      description: string;
      severity: "LOW" | "MEDIUM" | "HIGH";
      relatedActionIds: string[];
    }[]
  > {
    try {
      const text = await this.callClaude(buildPatternsPrompt(cases));
      // parseJson handles objects; for arrays try direct parse paths
      const raw = (() => {
        try {
          return JSON.parse(text.trim());
        } catch {
          // strip fences
          const stripped = text
            .replace(/^[\s\S]*?```(?:json)?\s*/m, "")
            .replace(/```[\s\S]*$/m, "")
            .trim();
          return JSON.parse(stripped);
        }
      })();
      return PatternSuggestionsSchema.parse(raw);
    } catch {
      return this.fallback.suggestPatterns(cases);
    }
  }

  async summarizeJournal(
    entry: JournalForAI,
  ): Promise<{ themes: string[]; linkedSkillSuggestions: string[] }> {
    try {
      const text = await this.callClaude(buildJournalPrompt(entry));
      const parsed = parseJson(text);
      return JournalSummarySchema.parse(parsed);
    } catch {
      return this.fallback.summarizeJournal(entry);
    }
  }

  async distillConversation(
    conversation: ConversationForAI,
    existingContext: DistillContext,
  ): Promise<KnowledgeDistillationResult> {
    try {
      const text = await this.callClaude(
        buildDistillPrompt(conversation, existingContext),
      );
      const parsed = parseJson(text);
      return DistillResultSchema.parse(parsed) as KnowledgeDistillationResult;
    } catch {
      return this.fallback.distillConversation(conversation, existingContext);
    }
  }
}
