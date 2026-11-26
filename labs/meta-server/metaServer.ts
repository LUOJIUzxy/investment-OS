/**
 * One MCP server in front of several others. Instead of putting every tool's
 * schema into the model's context, it exposes four tools for finding and
 * calling them step by step. The four names are the ones Uber's gateway post
 * gives for its "Omni MCP" (discover_server, discover_tools, get_tool_schema,
 * invoke_tool). That post does not state their parameters or return shapes, so
 * those are this lab's own design.
 */
import { inMemoryClient, type McpClient, type McpServerDef, type McpToolDef } from "./mcp";

interface Backend {
  name: string;
  description: string;
  client: McpClient;
  tools?: McpToolDef[];
}

const STOP_WORDS = new Set(["with", "from", "that", "this", "what", "which", "into", "about", "have", "does"]);
const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 3 && !STOP_WORDS.has(w));

const firstSentence = (text: string) => text.split(/(?<=\.)\s/)[0];
const str = (description: string) => ({ type: "string", description });

export function createMetaServer(servers: McpServerDef[]): McpServerDef {
  // Each backend is reached through an MCP client, so a real deployment swaps
  // the in-memory wiring for a stdio or HTTP connection and nothing else.
  const backends: Backend[] = servers.map((s) => ({
    name: s.name,
    description: s.description,
    client: inMemoryClient(s),
  }));

  // Listing a backend's tools costs the gateway, not the model's context.
  const toolsOf = async (backend: Backend) => (backend.tools ??= await backend.client.listTools());

  const backend = (name: unknown): Backend => {
    const found = backends.find((b) => b.name === name);
    if (!found) {
      throw new Error(`No server named "${String(name)}". Servers: ${backends.map((b) => b.name).join(", ")}.`);
    }
    return found;
  };

  const toolOf = async (b: Backend, name: unknown): Promise<McpToolDef> => {
    const tools = await toolsOf(b);
    const found = tools.find((t) => t.name === name);
    if (!found) {
      throw new Error(`${b.name} has no tool named "${String(name)}". Tools: ${tools.map((t) => t.name).join(", ")}.`);
    }
    return found;
  };

  return {
    name: "meta",
    description: "Gateway to every other server.",
    tools: [
      {
        name: "discover_server",
        description:
          "Step 1. Find which server can help with something. Give the intent in a few words; returns matching servers, best first, one per line as `name — what it covers`.",
        inputSchema: {
          type: "object",
          properties: { query: str("What you are trying to do, for example `latest price of a stock`.") },
          required: ["query"],
        },
        run: async (args) => {
          const wanted = words(String(args.query ?? ""));
          const scored = await Promise.all(
            backends.map(async (b) => {
              const tools = await toolsOf(b);
              const haystack = [b.name, b.description, ...tools.map((t) => `${t.name} ${t.description}`)]
                .join(" ")
                .toLowerCase();
              return { b, score: wanted.filter((w) => haystack.includes(w)).length };
            }),
          );
          const line = (b: Backend) => `${b.name} — ${b.description}`;
          const hits = scored.filter((s) => s.score > 0).sort((x, y) => y.score - x.score);
          return hits.length > 0
            ? hits.slice(0, 3).map((s) => line(s.b)).join("\n")
            : `No server matches "${String(args.query)}". All servers:\n${backends.map(line).join("\n")}`;
        },
      },
      {
        name: "discover_tools",
        description:
          "Step 2. List a server's tools, one per line as `name — what it does`. No schemas. Give `query` to narrow the list.",
        inputSchema: {
          type: "object",
          properties: {
            server: str("A server name from discover_server."),
            query: str("Optional words to filter the tools by."),
          },
          required: ["server"],
        },
        run: async (args) => {
          const tools = await toolsOf(backend(args.server));
          const wanted = words(String(args.query ?? ""));
          const matching = tools.filter((t) =>
            wanted.some((w) => `${t.name} ${t.description}`.toLowerCase().includes(w)),
          );
          return (matching.length > 0 ? matching : tools)
            .map((t) => `${t.name} — ${firstSentence(t.description)}`)
            .join("\n");
        },
      },
      {
        name: "get_tool_schema",
        description: "Step 3. Get one tool's full description and JSON schema. Do this before the first call to a tool.",
        inputSchema: {
          type: "object",
          properties: { server: str("The server name."), tool: str("The tool name from discover_tools.") },
          required: ["server", "tool"],
        },
        run: async (args) => JSON.stringify(await toolOf(backend(args.server), args.tool)),
      },
      {
        name: "invoke_tool",
        description: "Step 4. Call a tool on a server with arguments that fit its schema. Returns the tool's own result.",
        inputSchema: {
          type: "object",
          properties: {
            server: str("The server name."),
            tool: str("The tool name."),
            arguments: { type: "object", description: "Arguments for the tool, as its schema describes." },
          },
          required: ["server", "tool", "arguments"],
        },
        run: async (args) => {
          const b = backend(args.server);
          const tool = await toolOf(b, args.tool);
          const given = (args.arguments as Record<string, unknown>) ?? {};
          const missing = ((tool.inputSchema.required as string[]) ?? []).filter((key) => !(key in given));
          if (missing.length > 0) {
            throw new Error(
              `${b.name}.${tool.name} is missing required argument(s): ${missing.join(", ")}. ` +
                `Call get_tool_schema with server "${b.name}" and tool "${tool.name}" first.`,
            );
          }
          const result = await b.client.callTool(tool.name, given);
          const text = result.content.map((c) => c.text).join("\n");
          if (result.isError) throw new Error(text);
          return text;
        },
      },
    ],
  };
}
