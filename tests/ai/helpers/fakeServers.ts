/**
 * One local HTTP server that stands in for LangSmith's ingest API and for the
 * Anthropic and OpenAI APIs, so tracing can be tested end to end with the real
 * SDKs and nothing leaving the machine.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface TracedRun {
  id: string;
  name: string;
  run_type: string;
  parent_run_id?: string;
  inputs?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  extra?: { metadata?: Record<string, unknown> };
}

export interface FakeServers {
  url: string;
  /** Runs received so far, with each run's later update merged into it. */
  runs(): TracedRun[];
  /** Bodies of the requests made to the model APIs. */
  modelRequests: Record<string, unknown>[];
  /** Replies the fake model APIs give, in order. */
  modelReplies: unknown[];
  close(): Promise<void>;
}

export async function startFakeServers(): Promise<FakeServers> {
  const posted = new Map<string, TracedRun>();
  const modelRequests: Record<string, unknown>[] = [];
  const modelReplies: unknown[] = [];

  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      const json = (body: unknown, status = 200) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(body));
      };
      const path = (req.url ?? "").split("?")[0];
      if (path === "/info") {
        // Plain JSON batches instead of compressed multipart, so the test can read them.
        return json({ batch_ingest_config: { use_multipart_endpoint: false } });
      }
      if (path === "/runs/batch") {
        const body = JSON.parse(raw) as { post?: TracedRun[]; patch?: TracedRun[] };
        for (const run of [...(body.post ?? []), ...(body.patch ?? [])]) {
          posted.set(run.id, { ...posted.get(run.id), ...run });
        }
        return json({});
      }
      if (path === "/v1/messages" || path === "/chat/completions") {
        modelRequests.push(JSON.parse(raw) as Record<string, unknown>);
        const reply = modelReplies.shift();
        return reply ? json(reply) : json({ error: "no reply queued" }, 500);
      }
      return json({ error: `unexpected ${req.method} ${path}` }, 404);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}`,
    runs: () => [...posted.values()],
    modelRequests,
    modelReplies,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

export const anthropicText = (text: string) => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: "claude-opus-4-8",
  content: [{ type: "text", text }],
  stop_reason: "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 12, output_tokens: 3 },
});

export const anthropicToolUse = (name: string, input: Record<string, unknown>) => ({
  ...anthropicText(""),
  content: [{ type: "tool_use", id: "toolu_1", name, input }],
  stop_reason: "tool_use",
});

export const openaiText = (text: string) => ({
  id: "chatcmpl_1",
  object: "chat.completion",
  created: 0,
  model: "gpt-4o",
  choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: text } }],
  usage: { prompt_tokens: 9, completion_tokens: 2, total_tokens: 11 },
});

const TRACING_ENV = [
  "LANGSMITH_TRACING",
  "LANGSMITH_API_KEY",
  "LANGSMITH_ENDPOINT",
  "LANGSMITH_PROJECT",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_BASE_URL",
  "AI_MODEL",
];

/** Set env vars for one test; returns a function that puts the old values back. */
export function withEnv(values: Record<string, string | undefined>): () => void {
  const before = Object.fromEntries(TRACING_ENV.map((key) => [key, process.env[key]]));
  for (const key of TRACING_ENV) delete process.env[key];
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) process.env[key] = value;
  }
  return () => {
    for (const key of TRACING_ENV) {
      if (before[key] === undefined) delete process.env[key];
      else process.env[key] = before[key];
    }
  };
}
