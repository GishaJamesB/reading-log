// A tiny web server: serves the chat page and one JSON endpoint.
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ToolCall } from "./gemini.ts";

export type ChatHandler = (conversationId: string | undefined, message: string) =>
  Promise<{ conversationId: string; reply: string; toolCalls: ToolCall[] }>;

// public/ sits at the project root, two levels up from src/chat or dist/chat.
const PAGE = join(import.meta.dirname, "..", "..", "public", "index.html");
const MAX_BODY = 16 * 1024;

export function createChatServer(handle: ChatHandler): Server {
  return createServer(async (req, res) => {
    const send = (status: number, type: string, body: string) => {
      res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
      res.end(body);
    };
    const sendJson = (status: number, value: unknown) =>
      send(status, "application/json; charset=utf-8", JSON.stringify(value));

    try {
      if (req.method === "GET" && req.url === "/") {
        return send(200, "text/html; charset=utf-8", readFileSync(PAGE, "utf8"));
      }
      if (req.method === "POST" && req.url === "/api/chat") {
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > MAX_BODY) return sendJson(413, { error: "Message too long" });
        }
        let body: { conversationId?: unknown; message?: unknown };
        try { body = JSON.parse(raw); } catch { return sendJson(400, { error: "Invalid JSON" }); }
        const message = typeof body.message === "string" ? body.message.trim() : "";
        if (!message) return sendJson(400, { error: "Message is empty" });
        const id = typeof body.conversationId === "string" ? body.conversationId : undefined;
        return sendJson(200, await handle(id, message));
      }
      send(404, "text/plain", "Not found");
    } catch (err) {
      console.error(err);
      sendJson(500, { error: (err as Error).message });
    }
  });
}
