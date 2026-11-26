/**
 * labs/shared/agent.ts — the smallest agent loop the labs can share.
 *
 * `Model` is the seam: every lab runs against a scripted stand-in (see
 * `scripted`), and a real model plugs in by implementing the same function.
 * History is append-only; nothing here rewrites an earlier message.
 */

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export type Message =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ToolCall[] }
  | {
      role: "tool";
      toolCallId: string;
      name: string;
      content: string;
      isError?: boolean;
    };

export interface ModelTurn {
  text?: string;
  toolCalls?: ToolCall[];
}

/** One model call: the whole history in, the next turn out. */
export type Model = (
  history: readonly Message[],
) => ModelTurn | Promise<ModelTurn>;

export interface Tool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run(input: Record<string, unknown>): string | Promise<string>;
}

/**
 * What a `beforeTool` hook can decide about a pending call:
 *  - nothing: the tool runs;
 *  - `hold`: the tool does not run and the model reads this text as its result;
 *  - `pause`: the loop stops with the call left unanswered in the history.
 */
export type HookDecision =
  void | undefined | { hold: string } | { pause: true };

export interface Hooks {
  beforeTool?(
    call: ToolCall,
    history: readonly Message[],
  ): HookDecision | Promise<HookDecision>;
}

export interface AgentOptions {
  model: Model;
  tools: Tool[];
  /** Appended to in place. */
  history: Message[];
  hooks?: Hooks;
}

export type StepResult =
  | { status: "continue" }
  | { status: "done"; reply: string }
  | { status: "paused"; pending: ToolCall };

/** Tool calls in the latest assistant turn that have no result yet. */
export function unansweredCalls(history: readonly Message[]): ToolCall[] {
  let last = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role === "assistant") {
      last = i;
      break;
    }
  }
  if (last === -1) return [];
  const turn = history[last];
  if (turn.role !== "assistant" || !turn.toolCalls) return [];
  const answered = new Set<string>();
  for (const m of history.slice(last + 1)) {
    if (m.role === "tool") answered.add(m.toolCallId);
  }
  return turn.toolCalls.filter((c) => !answered.has(c.id));
}

/**
 * One step: finish any tool calls still owed from the last assistant turn,
 * or, when none are owed, ask the model for its next turn and run its calls.
 */
export async function stepAgent({
  model,
  tools,
  history,
  hooks,
}: AgentOptions): Promise<StepResult> {
  let owed = unansweredCalls(history);
  if (owed.length === 0) {
    const turn = await model(history);
    const text = turn.text ?? "";
    if (!turn.toolCalls?.length) {
      history.push({ role: "assistant", content: text });
      return { status: "done", reply: text };
    }
    history.push({
      role: "assistant",
      content: text,
      toolCalls: turn.toolCalls,
    });
    owed = turn.toolCalls;
  }

  for (const call of owed) {
    const decision = await hooks?.beforeTool?.(call, history);
    if (decision && "pause" in decision)
      return { status: "paused", pending: call };
    if (decision && "hold" in decision) {
      history.push({
        role: "tool",
        toolCallId: call.id,
        name: call.name,
        content: decision.hold,
      });
      continue;
    }
    const tool = tools.find((t) => t.name === call.name);
    if (!tool) {
      history.push({
        role: "tool",
        toolCallId: call.id,
        name: call.name,
        content: `Unknown tool: ${call.name}`,
        isError: true,
      });
      continue;
    }
    try {
      const content = await tool.run(call.input);
      history.push({
        role: "tool",
        toolCallId: call.id,
        name: call.name,
        content,
      });
    } catch (e) {
      history.push({
        role: "tool",
        toolCallId: call.id,
        name: call.name,
        content: e instanceof Error ? e.message : String(e),
        isError: true,
      });
    }
  }
  return { status: "continue" };
}

export type RunResult =
  | { status: "done"; reply: string }
  | { status: "paused"; reply: ""; pending: ToolCall };

/** Step until the model answers in text or a hook pauses the run. */
export async function runAgent(
  options: AgentOptions & { maxSteps?: number },
): Promise<RunResult> {
  const maxSteps = options.maxSteps ?? 20;
  for (let step = 0; step < maxSteps; step++) {
    const result = await stepAgent(options);
    if (result.status === "done")
      return { status: "done", reply: result.reply };
    if (result.status === "paused")
      return { status: "paused", reply: "", pending: result.pending };
  }
  throw new Error(`Agent did not finish within ${maxSteps} steps`);
}

/**
 * A stand-in model that plays fixed turns in order. It keeps no state of its
 * own: the turn is chosen by counting assistant messages in the history, so a
 * new process handed a saved history carries on from the right place.
 */
export function scripted(
  turns: ModelTurn[],
): (history: readonly Message[]) => ModelTurn {
  return (history) => {
    const index = history.filter((m) => m.role === "assistant").length;
    if (index >= turns.length) {
      throw new Error(
        `Script has ${turns.length} turn(s); turn ${index + 1} was requested`,
      );
    }
    return turns[index];
  };
}

/** Rough size of a string in tokens (about four characters each). Not a tokenizer. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
