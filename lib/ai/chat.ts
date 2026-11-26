import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import {
  buildDiscussSystemPrompt,
  renderDiscussMemory,
  type TimelineEntry,
} from "@/lib/prompts/discuss";
import type { RelevantMemoryContext } from "@/lib/memory";
import { getAIConfig, providerForModel } from "./config";
import { traceAnthropic, traced, traceOpenAI } from "./tracing";
import { pruneInBatches } from "./historyWindow";
import {
  SEARCH_PAST_CONVERSATIONS,
  runSearchPastConversations,
  type ToolContext,
  type ToolOutcome,
} from "./chatTools";
import {
  PRESENT_FORM,
  appendFormCard,
  parseFormCard,
  type FormCard,
} from "@/lib/ui/formCard";

export interface ChatTurn {
  /** Stored message id, when known — lets a search skip what is already in view. */
  id?: string;
  role: string; // USER | ASSISTANT | SYSTEM (Prisma stores it as a string)
  content: string;
}

export interface ChatOptions {
  /** The conversation being replied in; search results from it are labelled. */
  conversationId?: string;
  /** The user's other recent conversations, shown as a timeline in the memory note. */
  recentConversations?: TimelineEntry[];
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
 * batch and not a sliding window). The stored conversation is untouched, and
 * the dropped turns stay reachable through search_past_conversations.
 */
export const CHAT_HISTORY_WINDOW = { maxMessages: 40, batchSize: 20 };

/**
 * Rounds of tool use (searches, a form) allowed in one reply. The request
 * after the last round is sent with tool use switched off, so the model has
 * to answer.
 */
export const MAX_TOOL_ROUNDS = 3;

/** Every tool the coach has, in a fixed order (tools lead the cached prefix). */
const CHAT_TOOLS = [SEARCH_PAST_CONVERSATIONS, PRESENT_FORM];

const CACHE_BREAKPOINT = { type: "ephemeral" as const };

/**
 * Request layout, ordered by how often each part changes (prompt caches match
 * on the exact prefix, so anything volatile must come last):
 *
 *   tools         search + present_form; never change
 *   system        fixed coach prompt                      ← breakpoint
 *   messages      earlier turns, rendered the same way every request
 *   latest turn   the user's text                         ← breakpoint
 *                 this turn's retrieved memory (changes every turn; uncached)
 *   tool rounds   tool calls and results for this reply only
 *
 * On the next request the latest turn is replayed without its memory note or
 * tool rounds (neither is stored), so everything up to and including the
 * user's text is read back from the cache.
 */
export async function chatReply(
  history: ChatTurn[],
  memory: RelevantMemoryContext = EMPTY_MEMORY,
  options: ChatOptions = {},
): Promise<string> {
  // One trace per reply (when tracing is on; see lib/ai/tracing.ts). The model
  // calls underneath carry the full prompt, so this run records only which
  // message was answered and what came back.
  return traced("coach_reply", "chain", generateReply, {
    metadata: options.conversationId ? { thread_id: options.conversationId } : undefined,
    processInputs: (turns) => ({
      message: turns.filter((t) => t.role === "USER").at(-1)?.content ?? "",
      turns: turns.length,
    }),
    processOutputs: (reply) => ({ reply }),
  })(history, memory, options);
}

async function generateReply(
  history: ChatTurn[],
  memory: RelevantMemoryContext,
  options: ChatOptions,
): Promise<string> {
  const config = await getAIConfig();
  const provider = providerForModel(config.selectedModel);
  const systemPrompt = buildDiscussSystemPrompt();
  const memoryNote = renderDiscussMemory(memory, {
    timeline: options.recentConversations,
  });
  const turns = pruneInBatches(
    history
      .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
      .map((m) => ({
        id: m.id,
        role: m.role === "USER" ? ("user" as const) : ("assistant" as const),
        content: m.content,
      })),
    CHAT_HISTORY_WINDOW,
  );
  const lastIndex = turns.length - 1;
  const toolContext: ToolContext = {
    conversationId: options.conversationId,
    excludeIds: turns.flatMap((t) => (t.id ? [t.id] : [])),
  };
  // The form presented during this reply, if any. It is stored with the reply
  // text (see lib/ui/formCard.ts) and rendered by the chat UI.
  const shown: { card: FormCard | null } = { card: null };
  const withForm = (text: string) =>
    shown.card ? appendFormCard(text, shown.card) : text;

  if (provider === "openai") {
    if (!config.openaiApiKey) throw new Error("OpenAI API key not configured");
    const client = traceOpenAI(new OpenAI({ apiKey: config.openaiApiKey }));
    // OpenAI caches prompt prefixes automatically, so the same ordering
    // applies; there are no explicit breakpoints to place.
    let messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt },
      ...turns.map((t, i): OpenAI.Chat.ChatCompletionMessageParam => {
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
      }),
    ];
    const tools: OpenAI.Chat.ChatCompletionTool[] = CHAT_TOOLS.map((t) => ({
      type: "function",
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema,
      },
    }));

    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const response = await client.chat.completions.create({
        model: config.selectedModel,
        max_tokens: 1024,
        messages,
        tools,
        ...(round === MAX_TOOL_ROUNDS
          ? { tool_choice: "none" as const }
          : {}),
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
      const message = response.choices[0]?.message;
      const calls = message?.tool_calls ?? [];
      if (!message || calls.length === 0) {
        if (!message?.content) throw new Error("No content in OpenAI response");
        return withForm(message.content);
      }
      const results: OpenAI.Chat.ChatCompletionToolMessageParam[] = [];
      for (const call of calls) {
        const outcome =
          call.type === "function"
            ? await runTool(
                call.function.name,
                parseJson(call.function.arguments),
                toolContext,
                shown,
              )
            : { isError: true, content: `Unknown tool type: ${call.type}` };
        results.push({
          role: "tool",
          tool_call_id: call.id,
          // No error flag on this API — say it in the text.
          content: outcome.isError
            ? `Error: ${outcome.content}`
            : outcome.content,
        });
      }
      messages = [...messages, message, ...results];
    }
    throw new Error("Model kept requesting tools after the round limit");
  }

  // Anthropic (default)
  if (!config.anthropicApiKey)
    throw new Error("Anthropic API key not configured");
  const client = traceAnthropic(
    new Anthropic({ apiKey: config.anthropicApiKey }),
  );
  let messages: Anthropic.MessageParam[] = turns.map((t, i) => {
    const content: Anthropic.TextBlockParam[] = [
      { type: "text", text: t.content },
    ];
    if (t.role === "user" && i === lastIndex) {
      content[0].cache_control = CACHE_BREAKPOINT;
      if (memoryNote) content.push({ type: "text", text: memoryNote });
    }
    return { role: t.role, content };
  });
  const tools: Anthropic.Tool[] = CHAT_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    input_schema: t.inputSchema,
  }));

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const response = await client.messages.create({
      model: config.selectedModel,
      max_tokens: 1024,
      system: [
        { type: "text", text: systemPrompt, cache_control: CACHE_BREAKPOINT },
      ],
      tools,
      ...(round === MAX_TOOL_ROUNDS
        ? { tool_choice: { type: "none" as const } }
        : {}),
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
    if (response.stop_reason !== "tool_use") {
      const block = response.content.find((b) => b.type === "text");
      if (!block || block.type !== "text")
        throw new Error("No text block in response");
      return withForm(block.text);
    }
    // Every tool_use block gets its result, all in ONE user message.
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== "tool_use") continue;
      const outcome = await runTool(
        block.name,
        block.input,
        toolContext,
        shown,
      );
      results.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: outcome.content,
        ...(outcome.isError ? { is_error: true } : {}),
      });
    }
    // A new array each round: earlier requests keep the messages they sent.
    messages = [
      ...messages,
      { role: "assistant", content: response.content },
      { role: "user", content: results },
    ];
  }
  throw new Error("Model kept requesting tools after the round limit");
}

function runTool(
  name: string,
  input: unknown,
  ctx: ToolContext,
  shown: { card: FormCard | null },
): Promise<ToolOutcome> {
  return traced(name, "tool", () => executeTool(name, input, ctx, shown), {
    processInputs: () => ({ input }),
    processOutputs: (outcome) => ({ content: outcome.content, isError: outcome.isError }),
  })();
}

async function executeTool(
  name: string,
  input: unknown,
  ctx: ToolContext,
  shown: { card: FormCard | null },
): Promise<ToolOutcome> {
  if (name === SEARCH_PAST_CONVERSATIONS.name) {
    const outcome = await runSearchPastConversations(input, ctx);
    console.info(`[chat] ${name}`, {
      input,
      isError: outcome.isError,
      matches: outcome.matches,
    });
    return outcome;
  }
  if (name === PRESENT_FORM.name) {
    if (shown.card) {
      return { isError: true, content: "Only one form can be shown per reply." };
    }
    const parsed = parseFormCard(input);
    console.info(`[chat] ${name}`, { input, isError: !parsed.ok });
    if (!parsed.ok) return { isError: true, content: parsed.error };
    shown.card = parsed.card;
    return {
      isError: false,
      content:
        "The form is shown to the user under your reply. Do not repeat its fields in your text.",
    };
  }
  return { isError: true, content: `Unknown tool: ${name}` };
}

/** Tool arguments arrive as a JSON string; malformed JSON becomes "no input". */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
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
