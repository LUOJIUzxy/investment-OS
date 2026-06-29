import Anthropic from "@anthropic-ai/sdk";
import { buildDiscussSystemPrompt } from "@/lib/prompts/discuss";
import type { RelevantMemoryContext } from "@/lib/memory";

// Lazy singleton client (mirrors lib/ai/anthropic.ts).
let _client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!_client) {
    _client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  }
  return _client;
}

const MODEL = "claude-opus-4-8";

export interface ChatTurn {
  role: string; // USER | ASSISTANT | SYSTEM (Prisma stores it as a string)
  content: string;
}

const EMPTY_MEMORY: RelevantMemoryContext = {
  insights: [],
  principles: [],
  skills: [],
  mistakePatterns: [],
  actions: [],
  reviews: [],
  conversations: [],
};

/**
 * Anthropic-only coach chat reply. The caller MUST ensure ANTHROPIC_API_KEY is
 * set (AD-5: chat is never routed through the deterministic fallback). Uses the
 * discuss coach prompt so the no-buy/sell / no-price-prediction constraints
 * hold while enabling coach-style reflection with relevant memory injection.
 */
export async function chatReply(
  history: ChatTurn[],
  memory: RelevantMemoryContext = EMPTY_MEMORY,
): Promise<string> {
  const messages = history
    .filter((m) => m.role === "USER" || m.role === "ASSISTANT")
    .map((m) => ({
      role: m.role === "USER" ? ("user" as const) : ("assistant" as const),
      content: m.content,
    }));

  const response = await getClient().messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: buildDiscussSystemPrompt(memory),
    messages,
  });

  const block = response.content.find((b) => b.type === "text");
  if (!block || block.type !== "text") {
    throw new Error("No text block in response");
  }
  return block.text;
}
