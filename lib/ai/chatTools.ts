/**
 * lib/ai/chatTools.ts — the coach's one tool: grep over stored chat messages.
 *
 * The coach is otherwise limited to the 40 most recent messages of the current
 * conversation (see CHAT_HISTORY_WINDOW) plus distilled knowledge. The raw
 * record of what was said — pruned turns and every other conversation — stays
 * in the database, and this tool lets the model pull back the lines it needs
 * instead of carrying all of it in every request.
 *
 * Provider-neutral: chat.ts maps the definition onto each SDK's tool shape.
 */
import { searchMessages } from "@/lib/storage/conversations";

/** Longest accepted pattern; also bounds what a regular expression can cost. */
const MAX_PATTERN_LENGTH = 200;
/** Matches returned per search — a fixed ceiling on what one call adds to the prompt. */
const MAX_MATCHES = 8;

export const SEARCH_PAST_CONVERSATIONS = {
  name: "search_past_conversations",
  description:
    "Search the full text of this user's past coaching conversations, including earlier parts of the current conversation that are no longer visible to you. " +
    "Use it when the user refers to something discussed before that you cannot see, or when knowing whether a situation has come up before would sharpen your response. " +
    "Returns up to 8 matching messages, newest first, each with its date, conversation title, speaker (user or coach) and the text around the match. " +
    "Messages you can already see in this conversation are not repeated. " +
    "You must say what you expect to find before searching; the result repeats it so you can check the outcome against it.",
  inputSchema: {
    type: "object" as const,
    properties: {
      pattern: {
        type: "string",
        description:
          "Case-insensitive regular expression matched against each message, for example `NVDA|Nvidia` or `sold .* too early`. Prefer one or two distinctive words over a full sentence.",
      },
      expectation: {
        type: "string",
        description:
          "One sentence, written before you see any results: what you expect this search to show, for example `The user said they sold NVDA too early last spring`.",
      },
    },
    required: ["pattern", "expectation"],
    additionalProperties: false,
  },
};

export interface ToolContext {
  /** The conversation the coach is replying in; its matches are labelled as such. */
  conversationId?: string;
  /** Messages already in the model's context, left out of the results. */
  excludeIds?: string[];
}

export interface ToolOutcome {
  content: string;
  isError: boolean;
  /** How many messages matched in total (absent when the call was rejected). */
  matches?: number;
}

/**
 * Run one search_past_conversations call. Never throws for bad model input:
 * the model gets an error result it can read and correct.
 */
export async function runSearchPastConversations(
  input: unknown,
  ctx: ToolContext,
): Promise<ToolOutcome> {
  const { pattern, expectation } =
    typeof input === "object" && input !== null
      ? (input as { pattern?: unknown; expectation?: unknown })
      : { pattern: undefined, expectation: undefined };
  if (typeof pattern !== "string" || !pattern.trim()) {
    return {
      isError: true,
      content: "`pattern` is required and must be a non-empty string.",
    };
  }
  if (pattern.length > MAX_PATTERN_LENGTH) {
    return {
      isError: true,
      content: `\`pattern\` must be at most ${MAX_PATTERN_LENGTH} characters. Use one or two distinctive words.`,
    };
  }

  // Expected outcome: the model commits to what it expects BEFORE it sees the
  // results, and the result hands that back with an instruction to compare.
  // A model that only finds out afterwards tends to read whatever came back as
  // confirmation; an empty result in particular must not be answered around.
  if (typeof expectation !== "string" || !expectation.trim()) {
    return {
      isError: true,
      content:
        "`expectation` is required: say in one sentence what you expect this search to find, before you see the results.",
    };
  }
  const expected = `You expected: ${expectation.trim()}`;

  const { total, matches } = await searchMessages(pattern, {
    limit: MAX_MATCHES,
    excludeIds: ctx.excludeIds,
  });
  if (total === 0) {
    return {
      isError: false,
      matches: 0,
      content: [
        `No messages match "${pattern}".`,
        expected,
        "That expectation is not confirmed. Do not answer as if it were.",
      ].join("\n"),
    };
  }

  const count = `${total} ${total === 1 ? "message matches" : "messages match"} "${pattern}"`;
  const header =
    total > matches.length
      ? `${count}; showing the ${matches.length} newest. Use a narrower pattern to see the others.`
      : `${count} (newest first):`;
  const lines = matches.map((m) => {
    const day = m.createdAt.toISOString().slice(0, 10);
    const where =
      m.conversationId === ctx.conversationId
        ? "this conversation"
        : m.conversationTitle
          ? `"${m.conversationTitle}"`
          : "untitled conversation";
    const who = m.role === "USER" ? "user" : "coach";
    return `[${day}, ${where}, ${who}] ${m.snippet}`;
  });
  return {
    isError: false,
    matches: total,
    content: [
      header,
      ...lines,
      expected,
      "Check the lines above against that before you answer. If they do not show it, tell the user what you found instead.",
    ].join("\n"),
  };
}
