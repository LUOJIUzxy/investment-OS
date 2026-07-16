import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import { buildDiscussSystemPrompt } from "@/lib/prompts/discuss";
import type { RelevantMemoryContext } from "@/lib/memory";
import { getAIConfig, providerForModel } from "./config";

export interface ChatTurn {
  role: string; // USER | ASSISTANT | SYSTEM (Prisma stores it as a string)
  content: string;
}

const EMPTY_MEMORY: RelevantMemoryContext = {
  principles: [],
  insights: [],
  skills: [],
  mistakePatterns: [],
};

export async function chatReply(
  history: ChatTurn[],
  memory: RelevantMemoryContext = EMPTY_MEMORY,
): Promise<string> {
  const config = await getAIConfig();
  const provider = providerForModel(config.selectedModel);
  const systemPrompt = buildDiscussSystemPrompt(memory);
  const messages = history
    .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
    .map((m) => ({
      role: m.role === "USER" ? ("user" as const) : ("assistant" as const),
      content: m.content,
    }));

  if (provider === "openai") {
    if (!config.openaiApiKey) throw new Error("OpenAI API key not configured");
    const client = new OpenAI({ apiKey: config.openaiApiKey });
    const response = await client.chat.completions.create({
      model: config.selectedModel,
      max_tokens: 1024,
      messages: [{ role: "system", content: systemPrompt }, ...messages],
    });
    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error("No content in OpenAI response");
    return content;
  }

  // Anthropic (default)
  if (!config.anthropicApiKey)
    throw new Error("Anthropic API key not configured");
  const client = new Anthropic({ apiKey: config.anthropicApiKey });
  const response = await client.messages.create({
    model: config.selectedModel,
    max_tokens: 1024,
    system: systemPrompt,
    messages,
  });
  const block = response.content.find((b) => b.type === "text");
  if (!block || block.type !== "text")
    throw new Error("No text block in response");
  return block.text;
}
