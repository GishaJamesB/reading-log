import "./helpers/use-test-db.ts";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { connectReadingLog, type ToolBox } from "../src/chat/mcp.ts";
import { answer, type Conversation } from "../src/chat/gemini.ts";
import { createChatServer } from "../src/chat/web.ts";

describe("connectReadingLog", () => {
  let box: ToolBox;
  before(async () => { box = await connectReadingLog(); });
  after(() => box.close());

  it("exposes the four reading-log tools with JSON schemas", () => {
    assert.deepEqual(box.tools.map((t) => t.name).sort(),
      ["get_book", "list_books", "search_authors", "search_excerpts"]);
    assert.equal(box.tools.find((t) => t.name === "search_excerpts")?.inputSchema.type, "object");
  });

  it("calls a tool and returns its text", async () => {
    const r = await box.call("search_excerpts", { query: "തിരഞ്ഞെടുപ്പ്" });
    assert.equal(r.isError, false);
    assert.equal(JSON.parse(r.text)[0].id, 3);
  });

  it("reports bad input as a tool error instead of throwing", async () => {
    const r = await box.call("search_excerpts", { query: "" });
    assert.equal(r.isError, true);
  });
});

// A stand-in for ai.interactions that replays canned responses and records
// every request, so the loop can be tested without calling the API.
function fakeApi(responses: Record<string, unknown>[]) {
  const requests: any[] = [];
  return {
    requests,
    api: {
      create: async (p: Record<string, unknown>) => {
        requests.push(structuredClone(p));
        const next = responses.shift();
        if (!next) throw new Error("no more fake responses");
        return next as any;
      },
    },
  };
}

const fakeTools: ToolBox = {
  tools: [{ name: "list_books", description: "List books", inputSchema: { type: "object", properties: {} } }],
  call: async (name, args) => ({ text: JSON.stringify({ name, args, books: ["Test book"] }), isError: false }),
  close: async () => {},
};

const callStep = (id: string) => ({ type: "function_call", id, name: "list_books", arguments: { year: 2026 } });

describe("answer", () => {
  it("runs the tools Gemini asks for, then returns its reply", async () => {
    const { api, requests } = fakeApi([
      { id: "i1", status: "requires_action", steps: [callStep("c1")] },
      { id: "i2", status: "completed", steps: [], output_text: "You read Test book." },
    ]);
    const conversation: Conversation = {};
    const turn = await answer({ api, tools: fakeTools, conversation, userText: "What did I read?" });

    assert.equal(turn.reply, "You read Test book.");
    assert.deepEqual(turn.toolCalls, [{ name: "list_books", input: { year: 2026 }, isError: false }]);
    assert.equal(requests.length, 2);
    // first request: the question, the tools, no earlier conversation
    assert.equal(requests[0].input, "What did I read?");
    assert.equal(requests[0].tools[0].name, "list_books");
    assert.equal(requests[0].tools[0].type, "function");
    assert.equal("previous_interaction_id" in requests[0], false);
    // second request: the tool result, tied to the first interaction, tools sent again
    assert.equal(requests[1].previous_interaction_id, "i1");
    assert.equal(requests[1].input[0].type, "function_result");
    assert.equal(requests[1].input[0].call_id, "c1");
    assert.equal(requests[1].tools.length, 1);
    // the next question continues from the final interaction
    assert.equal(conversation.lastInteractionId, "i2");
  });

  it("continues an existing conversation", async () => {
    const { api, requests } = fakeApi([{ id: "i9", status: "completed", output_text: "Yes." }]);
    const conversation: Conversation = { lastInteractionId: "i2" };
    await answer({ api, tools: fakeTools, conversation, userText: "And then?" });
    assert.equal(requests[0].previous_interaction_id, "i2");
    assert.equal(conversation.lastInteractionId, "i9");
  });

  it("throws when Gemini reports a failure, leaving the conversation where it was", async () => {
    const { api } = fakeApi([{ id: "i3", status: "failed", errors: [{ message: "boom" }] }]);
    const conversation: Conversation = { lastInteractionId: "i2" };
    await assert.rejects(answer({ api, tools: fakeTools, conversation, userText: "x" }), /boom/);
    assert.equal(conversation.lastInteractionId, "i2");
  });

  it("stops after too many tool rounds, leaving the conversation where it was", async () => {
    const { api } = fakeApi(Array.from({ length: 20 }, (_, i) =>
      ({ id: `r${i}`, status: "requires_action", steps: [callStep(`c${i}`)] })));
    const conversation: Conversation = {};
    const turn = await answer({ api, tools: fakeTools, conversation, userText: "x", maxRounds: 3 });
    assert.match(turn.reply, /stopped/);
    assert.equal(turn.toolCalls.length, 3);
    assert.equal(conversation.lastInteractionId, undefined);
  });
});

describe("chat web server", () => {
  const seen: { id: string | undefined; message: string }[] = [];
  const server = createChatServer(async (id, message) => {
    seen.push({ id, message });
    return { conversationId: id ?? "c1", reply: `echo ${message}`, toolCalls: [] };
  });
  let base = "";
  before(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  after(() => new Promise<void>((r) => server.close(() => r())));

  it("serves the chat page", async () => {
    const res = await fetch(base + "/");
    assert.equal(res.status, 200);
    assert.match(await res.text(), /<title>Reading log/);
  });

  it("answers POST /api/chat and keeps the conversation id", async () => {
    const res = await fetch(base + "/api/chat", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversationId: "c9", message: "hi" }),
    });
    assert.deepEqual(await res.json(), { conversationId: "c9", reply: "echo hi", toolCalls: [] });
    assert.deepEqual(seen.at(-1), { id: "c9", message: "hi" });
  });

  it("rejects an empty message", async () => {
    const res = await fetch(base + "/api/chat", { method: "POST", body: JSON.stringify({ message: " " }) });
    assert.equal(res.status, 400);
  });

  it("returns 404 for anything else", async () => {
    assert.equal((await fetch(base + "/nope")).status, 404);
  });
});
