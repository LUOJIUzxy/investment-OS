/**
 * lib/ai/tracing.ts — optional LangSmith tracing for every model call.
 *
 * OFF unless both LANGSMITH_TRACING=true and LANGSMITH_API_KEY are set. While
 * it is off, the helpers here return exactly what they were given: no wrapper,
 * no LangSmith client, nothing that could make a request.
 *
 * While it is on, the full prompt and reply of each model call are sent to
 * LangSmith (LANGSMITH_ENDPOINT, or its US cloud by default). For this app
 * that means the investor's conversations, the retrieved knowledge shown to
 * the coach, and the results of searching past conversations. LangSmith's own
 * LANGSMITH_HIDE_INPUTS / LANGSMITH_HIDE_OUTPUTS switches blank those out and
 * keep timings, token counts and the shape of each trace.
 *
 * Traces are sent in the background, which suits a long-running server. On a
 * serverless host set LANGSMITH_TRACING_BACKGROUND=false or call
 * `flushTraces()` before the function returns.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type OpenAI from "openai";
import { Client } from "langsmith";
import { traceable } from "langsmith/traceable";
import { wrapAnthropic } from "langsmith/wrappers/anthropic";
import { wrapOpenAI } from "langsmith/wrappers/openai";

export function tracingEnabled(): boolean {
  return process.env.LANGSMITH_TRACING === "true" && Boolean(process.env.LANGSMITH_API_KEY);
}

let client: Client | null = null;

/** Created on first use, so the environment is read when tracing starts, not at import. */
function langsmith(): Client {
  return (client ??= new Client());
}

/** Record every `messages.create` on this client as a model run. */
export function traceAnthropic<T extends Anthropic>(sdk: T): T {
  if (!tracingEnabled()) return sdk;
  return wrapAnthropic(sdk, { client: langsmith(), tracingEnabled: true }) as unknown as T;
}

/** Record every `chat.completions.create` on this client as a model run. */
export function traceOpenAI<T extends OpenAI>(sdk: T): T {
  if (!tracingEnabled()) return sdk;
  return wrapOpenAI(sdk, { client: langsmith(), tracingEnabled: true }) as unknown as T;
}

export interface TracedOptions<A extends unknown[], R> {
  /** Attached to the run. `thread_id` groups runs into one conversation in LangSmith. */
  metadata?: Record<string, unknown>;
  /** What to record as the run's input, in place of the raw arguments. */
  processInputs?: (...args: A) => Record<string, unknown>;
  /** What to record as the run's output, in place of the raw return value. */
  processOutputs?: (result: R) => Record<string, unknown>;
}

/**
 * Record each call of `fn` as one run. Model calls and other traced functions
 * that run inside it appear nested under it.
 */
export function traced<A extends unknown[], R>(
  name: string,
  runType: "chain" | "tool",
  fn: (...args: A) => Promise<R>,
  options: TracedOptions<A, R> = {},
): (...args: A) => Promise<R> {
  if (!tracingEnabled()) return fn;
  return (...args: A) => {
    // The traced function takes one argument, the inputs as they should be
    // recorded; the real arguments reach `fn` through this closure.
    const shown =
      options.processInputs?.(...args) ?? (args.length === 1 ? { input: args[0] } : { args });
    let result!: R;
    const run = traceable(
      async (_shown: Record<string, unknown>) => {
        result = await fn(...args);
        return result;
      },
      {
        name,
        run_type: runType,
        client: langsmith(),
        tracingEnabled: true,
        metadata: options.metadata,
        ...(options.processOutputs
          ? { processOutputs: () => options.processOutputs!(result) }
          : {}),
      },
    );
    return run(shown);
  };
}

/** Wait until every trace queued so far has been sent. Does nothing while tracing is off. */
export async function flushTraces(): Promise<void> {
  await client?.awaitPendingTraceBatches();
}

/** Forget the LangSmith client, so the next traced call reads the environment again. For tests. */
export function resetTracing(): void {
  client = null;
}
