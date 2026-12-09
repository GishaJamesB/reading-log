import "./helpers/use-test-db.ts";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type pg from "pg";
import type { Hono } from "hono";
import { createWriterPool } from "../src/db.ts";
import { createApi } from "../src/app/api.ts";
import { resetFixture } from "./helpers/reset-fixture.ts";

let db: pg.Pool;
let app: Hono;
before(() => {
  db = createWriterPool();
  app = createApi({
    db,
    chat: async (id, message) => ({ conversationId: id ?? "c1", reply: `echo ${message}`, toolCalls: [] }),
  });
});
beforeEach(resetFixture);
after(async () => { await resetFixture(); await db.end(); });

async function call(method: string, path: string, body?: unknown) {
  const res = await app.request(path, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const newBook = (over: Record<string, unknown> = {}) => ({
  title: "പുതിയ പുസ്തകം", title_alt: "", author: { id: 1 }, period: { kind: "month", year: 2026, month: 2 }, ...over,
});

test("GET /api/books lists books with excerpt counts", async () => {
  const r = await call("GET", "/api/books");
  assert.equal(r.status, 200);
  assert.equal(r.body.length, 1);
  assert.equal(r.body[0].excerpt_count, 3);
});

test("GET /api/books/:id returns the book and its excerpts", async () => {
  const r = await call("GET", "/api/books/1");
  assert.equal(r.status, 200);
  assert.equal(r.body.excerpts.length, 3);
});

test("POST /api/books fills in the default label and trims", async () => {
  const r = await call("POST", "/api/books", newBook({ title: "  പുതിയ പുസ്തകം  " }));
  assert.equal(r.status, 201);
  assert.equal(r.body.title, "പുതിയ പുസ്തകം");
  assert.equal(r.body.title_alt, null);
  assert.equal(r.body.read_label, "Feb 2026");
  assert.equal(r.body.read_upper, "2026-03-01");
});

test("POST /api/books keeps a label the user typed", async () => {
  const r = await call("POST", "/api/books", newBook({ read_label: "early 2026" }));
  assert.equal(r.body.read_label, "early 2026");
});

test("blank required text is a 400 naming the field", async () => {
  let r = await call("POST", "/api/books", newBook({ title: "   " }));
  assert.equal(r.status, 400);
  assert.equal(r.body.field, "title");
  r = await call("POST", "/api/books/1/excerpts", { text: "\n  ", page: null, note: null });
  assert.equal(r.status, 400);
  assert.equal(r.body.field, "text");
  r = await call("PUT", "/api/authors/1", { name: " ", name_alt: null });
  assert.equal(r.status, 400);
  assert.equal(r.body.field, "name");
  r = await call("POST", "/api/books", newBook({ author: { new: { name: " ", name_alt: null } } }));
  assert.equal(r.status, 400);
});

test("impossible dates are a 400 on the period field", async () => {
  let r = await call("POST", "/api/books", newBook({ period: { kind: "day", date: "2026-02-30" } }));
  assert.equal(r.status, 400);
  assert.equal(r.body.field, "period");
  r = await call("POST", "/api/books", newBook({ period: { kind: "range", from: "2026-07-15", to: "2026-06-01" } }));
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "The end date is before the start date");
  r = await call("POST", "/api/books", newBook({ period: { kind: "month", year: 2026, month: 13 } }));
  assert.equal(r.status, 400);
});

test("missing records are a 404", async () => {
  for (const [m, p, b] of [
    ["PUT", "/api/excerpts/999", { text: "x", page: null, note: null }],
    ["DELETE", "/api/books/999", undefined],
    ["GET", "/api/books/999", undefined],
    ["DELETE", "/api/excerpts/999", undefined],
    ["GET", "/api/books/abc", undefined],
  ] as const) {
    const r = await call(m, p, b);
    assert.equal(r.status, 404, `${m} ${p}`);
    assert.equal(r.body.error, "This item no longer exists");
  }
});

test("an author with books cannot be deleted", async () => {
  const r = await call("DELETE", "/api/authors/1");
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "This author still has books");
});

test("a duplicate new author is a 409", async () => {
  const r = await call("POST", "/api/books", newBook({ author: { new: { name: "പരീക്ഷണ എഴുത്തുകാരി", name_alt: null } } }));
  assert.equal(r.status, 409);
  assert.equal(r.body.field, "author");
});

test("DELETE /api/books/:id says how many excerpts went with it", async () => {
  const r = await call("DELETE", "/api/books/1");
  assert.equal(r.status, 200);
  assert.equal(r.body.deletedExcerpts, 3);
});

test("PUT /api/books/:id returns the book and any orphaned author", async () => {
  const r = await call("PUT", "/api/books/1", newBook({ author: { new: { name: "മറ്റൊരാൾ", name_alt: null } } }));
  assert.equal(r.status, 200);
  assert.equal(r.body.orphanedAuthor.id, 1);
  assert.equal((await call("DELETE", "/api/authors/1")).status, 204);
});

test("excerpt page must be a positive whole number, blank note becomes null", async () => {
  let r = await call("POST", "/api/books/1/excerpts", { text: "x", page: 0, note: null });
  assert.equal(r.status, 400);
  assert.equal(r.body.field, "page");
  r = await call("POST", "/api/books/1/excerpts", { text: "x", page: 12, note: "  " });
  assert.equal(r.status, 201);
  assert.equal(r.body.note, null);
  assert.equal(r.body.page, 12);
});

test("PUT and DELETE /api/excerpts/:id", async () => {
  const r = await call("PUT", "/api/excerpts/1", { text: "മാറ്റി", page: 3, note: null });
  assert.equal(r.status, 200);
  assert.equal(r.body.text, "മാറ്റി");
  assert.equal((await call("DELETE", "/api/excerpts/1")).status, 204);
});

test("GET /api/authors", async () => {
  const r = await call("GET", "/api/authors");
  assert.deepEqual(r.body, [{ id: 1, name: "പരീക്ഷണ എഴുത്തുകാരി", name_alt: "Test Author", book_count: 1 }]);
});

test("bad JSON is a 400 and a body over 1 MB is a 413", async () => {
  assert.equal((await call("POST", "/api/books", "{not json")).status, 400);
  const big = { text: "x".repeat(1_100_000), page: null, note: null };
  assert.equal((await call("POST", "/api/books/1/excerpts", big)).status, 413);
});

test("POST /api/chat", async () => {
  let r = await call("POST", "/api/chat", { message: "hi" });
  assert.equal(r.status, 200);
  assert.equal(r.body.reply, "echo hi");
  r = await call("POST", "/api/chat", { message: " " });
  assert.equal(r.status, 400);
});

test("unknown API paths are a 404", async () => {
  assert.equal((await call("GET", "/api/nope")).status, 404);
});

test("requests from other sites are refused", async () => {
  const post = (headers: Record<string, string>) => app.request("/api/chat", {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ message: "hi" }),
  });
  assert.equal((await post({ origin: "https://evil.example" })).status, 403);
  assert.equal((await app.request("http://evil.example:3030/api/books")).status, 403);
  assert.equal((await post({ origin: "http://127.0.0.1:5173" })).status, 200);
  assert.equal((await app.request("http://127.0.0.1:3030/api/books")).status, 200);
  const plain = await app.request("/api/chat", { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ message: "hi" }) });
  assert.equal(plain.status, 415);
});

test("DELETE /api/books/:id reports an author left with no books", async () => {
  const r = await call("DELETE", "/api/books/1");
  assert.deepEqual(r.body, { deletedExcerpts: 3, orphanedAuthor: { id: 1, name: "പരീക്ഷണ എഴുത്തുകാരി", name_alt: "Test Author" } });
});
