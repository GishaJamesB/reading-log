// Connects to the reading-log MCP server the same way Claude Code or Claude
// desktop does: start it as a child process and talk MCP over stdin/stdout.
// Nothing here is specific to any model.
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";

export interface ToolSpec {
  name: string;
  description?: string;
  inputSchema: { type: "object"; [key: string]: unknown };
}

export interface ToolBox {
  tools: ToolSpec[];
  call(name: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean }>;
  close(): Promise<void>;
}

/**
 * The MCP server's environment: the usual safe defaults plus the read-only
 * MCP_DATABASE_URL when set (the tests point it at their own database).
 * Never DATABASE_URL, which can write.
 */
export function childEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return {
    ...getDefaultEnvironment(),
    ...(env.MCP_DATABASE_URL ? { MCP_DATABASE_URL: env.MCP_DATABASE_URL } : {}),
  };
}

export async function connectReadingLog(): Promise<ToolBox> {
  // Run src/server.ts through tsx when this file runs from source (tests, dev),
  // and the compiled dist/server.js otherwise.
  const fromSource = import.meta.filename.endsWith(".ts");
  const server = join(import.meta.dirname, "..", fromSource ? "server.ts" : "server.js");
  const client = new Client({ name: "reading-log-chat", version: "0.1.0" });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: fromSource ? ["--import", "tsx", server] : [server],
    env: childEnv(),
    stderr: "ignore",
  }));

  const { tools } = await client.listTools();
  return {
    tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })),
    async call(name, args) {
      try {
        const r = await client.callTool({ name, arguments: args });
        const content = (r.content ?? []) as { type: string; text?: string }[];
        const text = content.filter((c) => c.type === "text").map((c) => c.text).join("\n");
        return { text, isError: r.isError === true };
      } catch (err) {
        return { text: `Tool ${name} failed: ${(err as Error).message}`, isError: true };
      }
    },
    close: () => client.close(),
  };
}
