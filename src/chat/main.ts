// Starts the chat app: connects to the MCP server, then serves the chat page
// on this machine only (127.0.0.1), since every question uses API quota.
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { connectReadingLog } from "./mcp.ts";
import { answer, type Conversation } from "./gemini.ts";
import { createChatServer } from "./web.ts";

const envFile = join(import.meta.dirname, "..", "..", ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);
const port = Number(process.env.CHAT_PORT ?? 3030);

const tools = await connectReadingLog();
// Gemini stores each conversation; this map only remembers where each one got to.
const conversations = new Map<string, Conversation>();

const server = createChatServer(async (id, message) => {
  const conversationId = id && conversations.has(id) ? id : randomUUID();
  const conversation = conversations.get(conversationId) ?? {};
  conversations.set(conversationId, conversation);
  const turn = await answer({ tools, conversation, userText: message });
  return { conversationId, ...turn };
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Reading log chat: http://localhost:${port}`);
});

const stop = () => server.close(() => tools.close().finally(() => process.exit(0)));
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
