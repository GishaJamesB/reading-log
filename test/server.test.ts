// Starts the real server over stdio and talks to it as an MCP client would.
import "./helpers/use-test-db.ts";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const client = new Client({ name: "test", version: "0" });

before(async () => {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["--import", "tsx", "src/server.ts"],
      env: { ...process.env } as Record<string, string>,
    }),
  );
});
after(() => client.close());

const call = async (name: string, args: Record<string, unknown>) => {
  const r: any = await client.callTool({ name, arguments: args });
  return { isError: r.isError, data: JSON.parse(r.content[0].text) };
};

describe("MCP server", () => {
  it("lists four read-only tools", async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), ["get_book", "list_books", "search_authors", "search_excerpts"]);
    assert.ok(tools.every((t) => t.annotations?.readOnlyHint));
  });

  it("search_excerpts returns hits with book and author", async () => {
    const { data } = await call("search_excerpts", { query: "തിരഞ്ഞെടുപ്പ്" });
    assert.equal(data[0].id, 3);
    assert.equal(data[0].author.name_alt, "Test Author");
  });

  it("list_books filters by year", async () => {
    assert.equal((await call("list_books", { year: 2026 })).data.length, 1);
  });

  it("get_book needs an id or a title", async () => {
    assert.equal((await call("get_book", {})).isError, true);
    assert.equal((await call("get_book", { title: "Mazhayude" })).data.book.id, 1);
  });

  it("rejects invalid input", async () => {
    const r: any = await client.callTool({ name: "search_excerpts", arguments: { query: "" } });
    assert.equal(r.isError, true);
  });
});
