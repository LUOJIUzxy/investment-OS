/**
 * What each approach puts in the model's context, in estimated tokens
 * (characters ÷ 4, not a tokenizer):
 *
 *  - up front: every tool definition from every server, on every request;
 *  - meta: the four meta-tool definitions on every request, plus the discovery
 *    traffic (three calls and their results) for each tool actually used,
 *    which then stays in the history.
 *
 * The call to the tool itself costs the same either way and is left out.
 */
import { estimateTokens } from "../shared/agent";
import { downstreamServers } from "./downstream";
import { inMemoryClient } from "./mcp";
import { createMetaServer } from "./metaServer";

export interface CostComparison {
  toolsBehind: number;
  upfrontTokens: number;
  metaTokens: number;
  discoveryTokensPerTool: number;
  /** Tools one conversation can discover before the meta-server has cost more than loading everything. */
  breakEvenTools: number;
}

export async function compareCosts(): Promise<CostComparison> {
  const servers = downstreamServers();
  const allTools = servers.flatMap((s) =>
    s.tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
  );
  const meta = inMemoryClient(createMetaServer(servers));

  const discovery: [string, Record<string, unknown>][] = [
    ["discover_server", { query: "latest stock quote for a ticker" }],
    ["discover_tools", { server: "prices" }],
    ["get_tool_schema", { server: "prices", tool: "get_quote" }],
  ];
  let traffic = "";
  for (const [name, args] of discovery) {
    const result = await meta.callTool(name, args);
    traffic += JSON.stringify({ name, arguments: args }) + result.content.map((c) => c.text).join("\n");
  }

  const upfrontTokens = estimateTokens(JSON.stringify(allTools));
  const metaTokens = estimateTokens(JSON.stringify(await meta.listTools()));
  const discoveryTokensPerTool = estimateTokens(traffic);
  return {
    toolsBehind: allTools.length,
    upfrontTokens,
    metaTokens,
    discoveryTokensPerTool,
    breakEvenTools: Math.floor((upfrontTokens - metaTokens) / discoveryTokensPerTool),
  };
}
