// Starts the Reading log app on this machine only (127.0.0.1): the Library
// and Chat API, plus the built browser app from dist/web.
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createWriterPool } from "../db.ts";
import { connectReadingLog } from "../chat/mcp.ts";
import { answer, type Conversation } from "../chat/gemini.ts";
import { createApi } from "./api.ts";

const root = join(import.meta.dirname, "..", "..");
const envFile = join(root, ".env");
if (existsSync(envFile)) process.loadEnvFile(envFile);
const port = Number(process.env.APP_PORT ?? 3030);

const db = createWriterPool();
const tools = await connectReadingLog();
// Gemini stores each conversation; this map only remembers where each one got to.
const conversations = new Map<string, Conversation>();

const app = createApi({
  db,
  chat: async (id, message) => {
    const conversationId = id && conversations.has(id) ? id : randomUUID();
    const conversation = conversations.get(conversationId) ?? {};
    conversations.set(conversationId, conversation);
    const turn = await answer({ tools, conversation, userText: message });
    return { conversationId, ...turn };
  },
});

// The browser app (built by `npm run build`); `npm run dev` serves it from Vite instead.
const webDir = join(root, "dist", "web");
const indexFile = join(webDir, "index.html");
app.use("/*", serveStatic({ root: webDir }));
app.get("*", (c) =>
  existsSync(indexFile) ? c.html(readFileSync(indexFile, "utf8")) : c.text("Run npm run build first", 404));

const server = serve({ fetch: app.fetch, hostname: "127.0.0.1", port }, () => {
  console.log(`Reading log: http://localhost:${port}`);
});

const stop = () => server.close(() => {
  Promise.allSettled([tools.close(), db.end()]).finally(() => process.exit(0));
});
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
