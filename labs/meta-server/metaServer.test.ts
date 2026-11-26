// @vitest-environment node
import { describe, it, expect } from "vitest";
import { spawn } from "node:child_process";
import path from "node:path";
import { estimateTokens } from "../shared/agent";
import { handleRpc, inMemoryClient, type McpServerDef } from "./mcp";
import { downstreamServers } from "./downstream";
import { createMetaServer } from "./metaServer";
import { compareCosts } from "./cost";

const prices = downstreamServers().find((s) => s.name === "prices")!;
const meta = () => inMemoryClient(createMetaServer(downstreamServers()));
const text = (result: { content: { text: string }[] }) => result.content[0].text;

describe("minimal MCP server", () => {
  it("answers initialize, tools/list and tools/call", async () => {
    const init = await handleRpc(prices, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    const list = await handleRpc(prices, { jsonrpc: "2.0", id: 2, method: "tools/list" });
    const call = await handleRpc(prices, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "get_quote", arguments: { ticker: "NVDA" } },
    });

    expect(init).toMatchObject({ id: 1, result: { protocolVersion: "2025-06-18", serverInfo: { name: "prices" } } });
    expect((list as { result: { tools: { name: string }[] } }).result.tools.map((t) => t.name)).toEqual([
      "get_quote",
      "get_history",
      "get_fundamentals",
      "list_movers",
    ]);
    expect(call).toEqual({
      jsonrpc: "2.0",
      id: 3,
      result: { content: [{ type: "text", text: "NVDA 131.20 USD (+1.4% today)" }] },
    });
  });

  it("does not reply to a notification and rejects an unknown method", async () => {
    expect(await handleRpc(prices, { jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    expect(await handleRpc(prices, { jsonrpc: "2.0", id: 9, method: "resources/list" })).toEqual({
      jsonrpc: "2.0",
      id: 9,
      error: { code: -32601, message: "Method not found: resources/list" },
    });
  });

  it("reports a tool's own failure as a result the model can read, not a protocol error", async () => {
    const failing: McpServerDef = {
      name: "x",
      description: "x",
      tools: [{ name: "boom", description: "", inputSchema: { type: "object" }, run: () => { throw new Error("upstream is down"); } }],
    };

    const call = await handleRpc(failing, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "boom", arguments: {} } });

    expect(call).toMatchObject({ result: { isError: true, content: [{ type: "text", text: "upstream is down" }] } });
  });
});

describe("meta-server", () => {
  it("exposes four tools however many sit behind it", async () => {
    expect((await meta().listTools()).map((t) => t.name)).toEqual([
      "discover_server",
      "discover_tools",
      "get_tool_schema",
      "invoke_tool",
    ]);
  });

  it("discover_server finds the server for an intent", async () => {
    const result = await meta().callTool("discover_server", { query: "latest stock quote for a ticker" });

    expect(text(result).split("\n")[0]).toMatch(/^prices — /);
    expect(text(result)).not.toContain("calendar");
  });

  it("discover_server lists every server when nothing matches", async () => {
    const result = await meta().callTool("discover_server", { query: "zzzz" });

    expect(text(result)).toMatch(/^No server matches "zzzz"\. All servers:\nnotes — .*\nprices — .*\ncalendar — /);
  });

  it("discover_tools gives names and one line each, without schemas", async () => {
    const result = await meta().callTool("discover_tools", { server: "prices" });

    expect(text(result).split("\n")).toHaveLength(4);
    expect(text(result).split("\n")[0]).toBe("get_quote — Latest price for one ticker.");
    expect(text(result)).not.toContain("inputSchema");
  });

  it("get_tool_schema returns one tool's full definition", async () => {
    const result = await meta().callTool("get_tool_schema", { server: "prices", tool: "get_quote" });

    expect(JSON.parse(text(result))).toMatchObject({
      name: "get_quote",
      inputSchema: { type: "object", required: ["ticker"] },
    });
  });

  it("invoke_tool passes the call through to the server behind it", async () => {
    const result = await meta().callTool("invoke_tool", {
      server: "prices",
      tool: "get_quote",
      arguments: { ticker: "NVDA" },
    });

    expect(text(result)).toBe("NVDA 131.20 USD (+1.4% today)");
  });

  it("invoke_tool stops a call that is missing a required argument and points at the schema", async () => {
    const result = await meta().callTool("invoke_tool", { server: "prices", tool: "get_quote", arguments: {} });

    expect(result.isError).toBe(true);
    expect(text(result)).toBe(
      'prices.get_quote is missing required argument(s): ticker. Call get_tool_schema with server "prices" and tool "get_quote" first.',
    );
  });

  it("names what exists when the server or tool is wrong", async () => {
    const m = meta();

    expect(text(await m.callTool("discover_tools", { server: "stocks" }))).toBe(
      'No server named "stocks". Servers: notes, prices, calendar.',
    );
    expect(text(await m.callTool("get_tool_schema", { server: "prices", tool: "quote" }))).toBe(
      'prices has no tool named "quote". Tools: get_quote, get_history, get_fundamentals, list_movers.',
    );
  });
});

describe("schema cost: all up front versus the four meta-tools", () => {
  it("measures both from the real definitions and the real discovery traffic", async () => {
    const cost = await compareCosts();
    const allTools = downstreamServers().flatMap((s) =>
      s.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
    );

    expect(cost.toolsBehind).toBe(12);
    expect(cost.upfrontTokens).toBe(estimateTokens(JSON.stringify(allTools)));
    expect(cost.metaTokens).toBeLessThan(cost.upfrontTokens);
    expect(cost.discoveryTokensPerTool).toBeGreaterThan(0);
    // The meta-server is cheaper only until this many tools have been discovered in one conversation.
    expect(cost.breakEvenTools).toBe(
      Math.floor((cost.upfrontTokens - cost.metaTokens) / cost.discoveryTokensPerTool),
    );
  });
});

describe("over stdio", () => {
  it("runs as a real process speaking newline-delimited JSON-RPC", async () => {
    const child = spawn(path.resolve("node_modules/.bin/tsx"), [path.resolve("labs/meta-server/server.ts")], {
      stdio: ["pipe", "pipe", "inherit"],
    });
    const lines: string[] = [];
    let buffer = "";
    const got = (n: number) =>
      new Promise<void>((resolve) => {
        const check = () => (lines.length >= n ? resolve() : setTimeout(check, 20));
        check();
      });
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      const parts = buffer.split("\n");
      buffer = parts.pop()!;
      lines.push(...parts.filter(Boolean));
    });

    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }) + "\n");
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) + "\n");
    await got(2);
    child.kill();

    expect(JSON.parse(lines[0])).toMatchObject({ id: 1, result: { serverInfo: { name: "meta" } } });
    expect(JSON.parse(lines[1]).result.tools).toHaveLength(4);
  }, 20_000);
});
