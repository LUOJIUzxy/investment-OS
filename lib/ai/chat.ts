import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import {
  buildDiscussSystemPrompt,
  renderDiscussMemory,
} from "@/lib/prompts/discuss";
import type { RelevantMemoryContext } from "@/lib/memory";
import { getAIConfig, providerForModel } from "./config";
import { pruneInBatches, type WindowTurn } from "./historyWindow";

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

/**
 * History bound. At most 40 messages are sent; when the conversation outgrows
 * that, the oldest 20 are dropped in one step (see historyWindow.ts for why a
 * batch and not a sliding window). The stored conversation is untouched.
 */
export const CHAT_HISTORY_WINDOW = { maxMessages: 40, batchSize: 20 };

const CACHE_BREAKPOINT = { type: "ephemeral" as const };

/**
 * Request layout, ordered by how often each part changes (prompt caches match
 * on the exact prefix, so anything volatile must come last):
 *
 *   system        fixed coach prompt                      ← breakpoint
 *   messages      earlier turns, rendered the same way every request
 *   latest turn   the user's text                         ← breakpoint
 *                 this turn's retrieved memory (changes every turn; uncached)
 *
 * On the next request the latest turn is replayed without its memory note, so
 * everything up to and including the user's text is read back from the cache.
 */
export async function chatReply(
  history: ChatTurn[],
  memory: RelevantMemoryContext = EMPTY_MEMORY,
): Promise<string> {
  const config = await getAIConfig();
  const provider = providerForModel(config.selectedModel);
  const systemPrompt = buildDiscussSystemPrompt();
  const memoryNote = renderDiscussMemory(memory);
  const turns = pruneInBatches(
    history
      .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
      .map((m): WindowTurn => ({
        role: m.role === "USER" ? "user" : "assistant",
        content: m.content,
      })),
    CHAT_HISTORY_WINDOW,
  );
  const lastIndex = turns.length - 1;

  if (provider === "openai") {
    if (!config.openaiApiKey) throw new Error("OpenAI API key not configured");
    const client = new OpenAI({ apiKey: config.openaiApiKey });
    // OpenAI caches prompt prefixes automatically, so the same ordering
    // applies; there are no explicit breakpoints to place.
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = turns.map(
      (t, i) => {
        if (t.role === "user" && i === lastIndex && memoryNote) {
          return {
            role: "user",
            content: [
              { type: "text", text: t.content },
              { type: "text", text: memoryNote },
            ],
          };
        }
        return { role: t.role, content: t.content };
      },
    );
    const response = await client.chat.completions.create({
      model: config.selectedModel,
      max_tokens: 1024,
      messages: [{ role: "system", content: systemPrompt }, ...messages],
    });
    if (response.usage) {
      const cacheRead =
        response.usage.prompt_tokens_details?.cached_tokens ?? 0;
      logPromptTokens({
        cacheRead,
        cacheWrite: 0,
        uncached: response.usage.prompt_tokens - cacheRead,
        turnsSent: turns.length,
      });
    }
    const content = response.choices[0]?.message?.content;
    if (!content) throw new Error("No content in OpenAI response");
    return content;
  }

  // Anthropic (default)
  if (!config.anthropicApiKey)
    throw new Error("Anthropic API key not configured");
  const client = new Anthropic({ apiKey: config.anthropicApiKey });
  const messages: Anthropic.MessageParam[] = turns.map((t, i) => {
    const content: Anthropic.TextBlockParam[] = [
      { type: "text", text: t.content },
    ];
    if (t.role === "user" && i === lastIndex) {
      content[0].cache_control = CACHE_BREAKPOINT;
      if (memoryNote) content.push({ type: "text", text: memoryNote });
    }
    return { role: t.role, content };
  });
  const response = await client.messages.create({
    model: config.selectedModel,
    max_tokens: 1024,
    system: [
      { type: "text", text: systemPrompt, cache_control: CACHE_BREAKPOINT },
    ],
    messages,
  });
  if (response.usage) {
    logPromptTokens({
      cacheRead: response.usage.cache_read_input_tokens ?? 0,
      cacheWrite: response.usage.cache_creation_input_tokens ?? 0,
      uncached: response.usage.input_tokens,
      turnsSent: turns.length,
    });
  }
  const block = response.content.find((b) => b.type === "text");
  if (!block || block.type !== "text")
    throw new Error("No text block in response");
  return block.text;
}

/**
 * The only ground truth that caching works. In a healthy conversation
 * `cacheRead` grows turn over turn and `cacheWrite` stays small; `cacheRead`
 * stuck at 0 means the prefix is changing between requests (or is still below
 * the model's minimum cacheable size).
 */
function logPromptTokens(tokens: {
  cacheRead: number;
  cacheWrite: number;
  uncached: number;
  turnsSent: number;
}): void {
  console.info("[chat] prompt tokens", tokens);
}
