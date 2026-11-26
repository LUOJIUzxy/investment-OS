import OpenAI from "openai";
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
import { traceOpenAI } from "./tracing";
import { z } from "zod";

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text.trim());
  } catch {
    // fall through
  }
  const stripped = text
    .replace(/^[\s\S]*?```(?:json)?\s*/m, "")
    .replace(/```[\s\S]*$/m, "")
    .trim();
  try {
    return JSON.parse(stripped);
  } catch {
    // fall through
  }
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    return JSON.parse(text.slice(first, last + 1));
  }
  throw new Error("No parseable JSON found in response");
}

export class OpenAIProvider implements AIProvider {
  private readonly model: string;
  private readonly apiKey: string;
  private _client: OpenAI | null = null;
  private fallback = new FallbackProvider();

  constructor(model: string, apiKey: string) {
    this.model = model;
    this.apiKey = apiKey;
  }

  private getClient(): OpenAI {
    if (!this._client)
      this._client = traceOpenAI(new OpenAI({ apiKey: this.apiKey }));
    return this._client;
  }

  private async callOpenAI(
    userPrompt: string,
    maxTokens = 4096,
  ): Promise<string> {
    const response = await this.getClient().chat.completions.create({
      model: this.model,
      max_tokens: maxTokens,
      messages: [
        { role: "system", content: SYSTEM_TONE },
        { role: "user", content: userPrompt },
      ],
    });
    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error("No content in OpenAI response");
    return content;
  }

  async completeRecord(
    input: Partial<ActionInputT>,
  ): Promise<{ followUpQuestions: string[]; summary: string }> {
    const Schema = z.object({
      followUpQuestions: z.array(z.string()),
      summary: z.string(),
    });
    try {
      const text = await this.callOpenAI(buildRecordPrompt(input));
      return Schema.parse(parseJson(text));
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
      const text = await this.callOpenAI(
        buildReviewPrompt(action as Partial<ActionInputT>, review),
      );
      return Schema.parse(parseJson(text));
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
      const text = await this.callOpenAI(
        buildExtractSkillPrompt(action as Partial<ActionInputT>, review),
      );
      return Schema.parse(parseJson(text));
    } catch {
      return this.fallback.extractSkill(action, review);
    }
  }

  async decisionCheck(
    input: DecisionInputT,
    context: DecisionContext,
  ): Promise<DecisionReport> {
    try {
      const text = await this.callOpenAI(
        buildDecisionCheckPrompt(input, context),
      );
      const report = ReportSchema.parse(parseJson(text)) as DecisionReport;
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
      const text = await this.callOpenAI(buildPatternsPrompt(cases));
      const raw = (() => {
        try {
          return JSON.parse(text.trim());
        } catch {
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
      const text = await this.callOpenAI(buildJournalPrompt(entry));
      return JournalSummarySchema.parse(parseJson(text));
    } catch {
      return this.fallback.summarizeJournal(entry);
    }
  }

  async distillConversation(
    conversation: ConversationForAI,
    existingContext: DistillContext,
  ): Promise<KnowledgeDistillationResult> {
    try {
      const text = await this.callOpenAI(
        buildDistillPrompt(conversation, existingContext),
      );
      return DistillResultSchema.parse(
        parseJson(text),
      ) as KnowledgeDistillationResult;
    } catch {
      return this.fallback.distillConversation(conversation, existingContext);
    }
  }
}
