/**
 * The part of the Model Context Protocol this lab needs, written by hand so
 * nothing has to be installed: JSON-RPC 2.0 with `initialize`, `ping`,
 * `tools/list` and `tools/call`, and a stdio transport of one JSON message per
 * line. It has not been run against a real MCP client or the official SDK.
 */
import { createInterface } from "node:readline";

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface McpServerTool extends McpToolDef {
  run(args: Record<string, unknown>): string | Promise<string>;
}

export interface McpServerDef {
  name: string;
  description: string;
  tools: McpServerTool[];
}

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  /** Absent on a notification, which gets no reply. */
  id?: number | string;
  method: string;
  params?: Record<string, unknown>;
}

export type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: number | string | null; result: unknown }
  | { jsonrpc: "2.0"; id: number | string | null; error: { code: number; message: string } };

export interface CallResult {
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

const PROTOCOL_VERSION = "2025-06-18";

export async function handleRpc(
  server: McpServerDef,
  request: JsonRpcRequest,
): Promise<JsonRpcResponse | null> {
  if (request.id === undefined) return null;
  const id = request.id;
  const ok = (result: unknown): JsonRpcResponse => ({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string): JsonRpcResponse => ({
    jsonrpc: "2.0",
    id,
    error: { code, message },
  });

  switch (request.method) {
    case "initialize":
      return ok({
        protocolVersion: String(request.params?.protocolVersion ?? PROTOCOL_VERSION),
        capabilities: { tools: {} },
        serverInfo: { name: server.name, version: "0.1.0" },
      });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({
        tools: server.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
      });
    case "tools/call": {
      const tool = server.tools.find((t) => t.name === request.params?.name);
      if (!tool) return fail(-32602, `Unknown tool: ${String(request.params?.name)}`);
      // A tool that fails is still a successful protocol exchange: the model reads the error as a result.
      try {
        const text = await tool.run((request.params?.arguments as Record<string, unknown>) ?? {});
        return ok({ content: [{ type: "text", text }] } satisfies CallResult);
      } catch (e) {
        const text = e instanceof Error ? e.message : String(e);
        return ok({ content: [{ type: "text", text }], isError: true } satisfies CallResult);
      }
    }
    default:
      return fail(-32601, `Method not found: ${request.method}`);
  }
}

export class McpClient {
  private nextId = 1;
  constructor(private readonly send: (request: JsonRpcRequest) => Promise<JsonRpcResponse | null>) {}

  private async request(method: string, params?: Record<string, unknown>): Promise<unknown> {
    const response = await this.send({ jsonrpc: "2.0", id: this.nextId++, method, params });
    if (!response) throw new Error(`No reply to ${method}`);
    if ("error" in response) throw new Error(response.error.message);
    return response.result;
  }

  async initialize(): Promise<void> {
    await this.request("initialize", {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: "lab-client", version: "0.1.0" },
    });
    await this.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  }

  async listTools(): Promise<McpToolDef[]> {
    return ((await this.request("tools/list")) as { tools: McpToolDef[] }).tools;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<CallResult> {
    return (await this.request("tools/call", { name, arguments: args })) as CallResult;
  }
}

/** A client wired straight to a server: the same messages, no transport. */
export function inMemoryClient(server: McpServerDef): McpClient {
  return new McpClient((request) => handleRpc(server, request));
}

/** Serve on stdin/stdout, one JSON message per line. */
export function serveStdio(server: McpServerDef): void {
  const lines = createInterface({ input: process.stdin });
  lines.on("line", async (line) => {
    if (!line.trim()) return;
    let response: JsonRpcResponse | null;
    try {
      response = await handleRpc(server, JSON.parse(line) as JsonRpcRequest);
    } catch {
      response = { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } };
    }
    if (response) process.stdout.write(JSON.stringify(response) + "\n");
  });
}
