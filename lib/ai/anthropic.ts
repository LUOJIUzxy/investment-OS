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
import {
  ReportSchema,
  type AIProvider,
  type ActionForAI,
  type DecisionContext,
} from "./provider";
import { FallbackProvider } from "./fallback";
import { z } from "zod";

// Lazy singleton client
let _client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!_client) {
    _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return _client;
}

const MODEL = "claude-opus-4-8";

/**
 * Call the API and get the text content of the first message block.
 */
async function callClaude(
  userPrompt: string,
  maxTokens = 4096,
): Promise<string> {
  const client = getClient();
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    system: SYSTEM_TONE,
    messages: [{ role: "user", content: userPrompt }],
  });

  const block = response.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") {
    throw new Error("No text block in response");
  }
  return block.text;
}

/**
 * Parse JSON from a Claude response (strips markdown fences if present).
 */
function parseJson(text: string): unknown {
  const stripped = text
    .replace(/^```(?:json)?\s*/m, "")
    .replace(/```\s*$/m, "")
    .trim();
  return JSON.parse(stripped);
}

/**
 * AnthropicProvider — calls claude-opus-4-8 and validates responses with Zod.
 * On any error or validation failure, delegates to FallbackProvider.
 */
export class AnthropicProvider implements AIProvider {
  private fallback = new FallbackProvider();

  async completeRecord(
    input: Partial<ActionInputT>,
  ): Promise<{ followUpQuestions: string[]; summary: string }> {
    const Schema = z.object({
      followUpQuestions: z.array(z.string()),
      summary: z.string(),
    });
    try {
      const text = await callClaude(buildRecordPrompt(input));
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
      const text = await callClaude(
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
      const text = await callClaude(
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
      const text = await callClaude(buildDecisionCheckPrompt(input, context));
      const parsed = parseJson(text);
      return ReportSchema.parse(parsed) as DecisionReport;
    } catch {
      return this.fallback.decisionCheck(input, context);
    }
  }
}
