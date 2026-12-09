// The only model-specific part of the chat app. It sends the question and the
// MCP tools to Gemini (Interactions API), runs whatever tools Gemini asks for,
// sends the results back, and repeats until Gemini writes its answer.
import { GoogleGenAI, type Interactions } from "@google/genai";
import type { ToolBox } from "./mcp.ts";

const MODEL = process.env.GEMINI_MODEL || "gemini-4-hydrogen";

const SYSTEM = `You answer questions about the user's personal reading log: the books they have read,
their authors, when they read them, and excerpts they saved. Use the tools to look things up;
never invent books, dates or excerpts.

Most books and excerpts are in Malayalam. Search excerpts with Malayalam words, translating the
user's English words first when needed, and try a different spelling or a shorter word if a search
finds nothing. Quote excerpts exactly as stored and say which book they come from.
Answer in the language the user writes in. Keep answers short and use plain Markdown.`;

import type { ToolCall } from "../shared/types.ts";
export type { ToolCall };
export interface Turn { reply: string; toolCalls: ToolCall[] }

/** Gemini keeps the conversation on its side; we only remember where it got to. */
export interface Conversation { lastInteractionId?: string }

type InteractionsApi = {
  create(params: Record<string, unknown>): Promise<Pick<Interactions.Interaction, "id" | "status" | "steps" | "output_text" | "errors">>;
};

let defaultApi: InteractionsApi | undefined;
function realApi(): InteractionsApi {
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set (see .env.example)");
  defaultApi ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }).interactions as unknown as InteractionsApi;
  return defaultApi;
}

export async function answer(opts: {
  tools: ToolBox;
  conversation: Conversation;
  userText: string;
  api?: InteractionsApi;
  /** Most tool rounds before giving up, to bound cost if something loops. */
  maxRounds?: number;
}): Promise<Turn> {
  const { tools, conversation, userText, maxRounds = 8 } = opts;
  const api = opts.api ?? realApi();
  // Tools and the system instruction are not stored with the conversation,
  // so they go with every request.
  const toolDefs = tools.tools.map((t) => ({
    type: "function", name: t.name, description: t.description ?? "", parameters: t.inputSchema,
  }));
  const toolCalls: ToolCall[] = [];

  let input: unknown = userText;
  let previous = conversation.lastInteractionId;

  for (let round = 0; round < maxRounds; round++) {
    const res = await api.create({
      model: MODEL,
      system_instruction: SYSTEM,
      tools: toolDefs,
      input,
      ...(previous ? { previous_interaction_id: previous } : {}),
    });
    previous = res.id;

    if (res.status === "failed") {
      throw new Error(res.errors?.map((e) => JSON.stringify(e)).join("; ") || "Gemini request failed");
    }

    const calls = (res.steps ?? []).filter(
      (s): s is Extract<Interactions.Step, { type: "function_call" }> => s.type === "function_call");

    if (calls.length === 0) {
      // Only move the conversation on once the question is fully answered, so a
      // failed or abandoned question never leaves unanswered tool calls behind.
      conversation.lastInteractionId = res.id;
      const text = (res.output_text ?? "").trim();
      const cut = res.status === "incomplete" ? "\n\n_(answer cut short)_" : "";
      return { reply: (text || "(no answer)") + cut, toolCalls };
    }

    // Gemini may ask for several tools at once: run them together and send
    // every result back in one request.
    input = await Promise.all(calls.map(async (c) => {
      const r = await tools.call(c.name, c.arguments);
      toolCalls.push({ name: c.name, input: c.arguments, isError: r.isError });
      return {
        type: "function_result", call_id: c.id, name: c.name, is_error: r.isError,
        result: [{ type: "text", text: r.text }],
      };
    }));
  }

  return { reply: "I stopped after too many lookups without an answer. Try a narrower question.", toolCalls };
}
