import "./helpers/use-test-db.ts";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type pg from "pg";
import { createWriterPool } from "../src/db.ts";
import * as lib from "../src/library.ts";
import type { BookInput } from "../src/shared/types.ts";
import { resetFixture } from "./helpers/reset-fixture.ts";

let db: pg.Pool;
before(() => { db = createWriterPool(); });
beforeEach(resetFixture);
after(async () => { await resetFixture(); await db.end(); });

const sept: BookInput["period"] = { kind: "month", year: 2026, month: 9 };
const book = (over: Partial<BookInput> = {}): BookInput => ({
  title: "പുതിയ പുസ്തകം", title_alt: null, author: { id: 1 }, period: sept, read_label: "Sept 2026", ...over,
});
const newAuthor = (name: string, name_alt: string | null = null) => ({ new: { name, name_alt } });

test("createBook with a new author stores the month as a range", async () => {
  const b = await lib.createBook(db, book({ author: newAuthor("പുതിയ എഴുത്തുകാരൻ", "New Writer") }));
  assert.equal(b.read_lower, "2026-09-01");
  assert.equal(b.read_upper, "2026-10-01");
  assert.equal(b.read_precision, "month");
  assert.equal(b.read_label, "Sept 2026");
  assert.equal(b.author.id, 2);
  assert.equal(b.author.name_alt, "New Writer");
  assert.equal(b.excerpt_count, 0);
});

test("a new author with an existing name is a Conflict and saves nothing", async () => {
  await assert.rejects(lib.createBook(db, book({ author: newAuthor("പരീക്ഷണ എഴുത്തുകാരി") })), lib.Conflict);
  assert.equal((await lib.listAuthors(db)).length, 1);
  assert.equal((await lib.listBooks(db)).length, 1);
});

test("an existing name typed with an old-style chillu is a Conflict", async () => {
  await lib.createBook(db, book({ author: newAuthor("ഗോപാലൻ") }));
  await assert.rejects(
    lib.createBook(db, book({ author: newAuthor("ഗോപാല" + "ന്‍") })),
    (err) => err instanceof lib.Conflict && err.message === "An author with this name already exists",
  );
});

test("moving a book away from an author's last book reports the orphaned author", async () => {
  const r = await lib.updateBook(db, 1, book({ author: newAuthor("മറ്റൊരാൾ") }));
  assert.equal(r.orphanedAuthor?.id, 1);
  assert.equal(r.book.author.name, "മറ്റൊരാൾ");
  await lib.deleteAuthor(db, 1);
  assert.equal((await lib.listAuthors(db)).length, 1);
});

test("updateBook keeping the author orphans nobody", async () => {
  const r = await lib.updateBook(db, 1, book());
  assert.equal(r.orphanedAuthor, null);
  assert.equal(r.book.title, "പുതിയ പുസ്തകം");
});

test("an author with books cannot be deleted", async () => {
  await assert.rejects(lib.deleteAuthor(db, 1),
    (err) => err instanceof lib.Conflict && err.message === "This author still has books");
});

test("deleteBook removes its excerpts and says how many", async () => {
  assert.equal((await lib.deleteBook(db, 1)).deletedExcerpts, 3);
  await assert.rejects(lib.getBook(db, 1), lib.NotFound);
});

test("changing or deleting a missing record is NotFound", async () => {
  const e = { text: "x", page: null, note: null };
  await assert.rejects(lib.updateExcerpt(db, 999, e), lib.NotFound);
  await assert.rejects(lib.deleteExcerpt(db, 999), lib.NotFound);
  await assert.rejects(lib.createExcerpt(db, 999, e), lib.NotFound);
  await assert.rejects(lib.updateBook(db, 999, book()), lib.NotFound);
  await assert.rejects(lib.deleteBook(db, 999), lib.NotFound);
  await assert.rejects(lib.updateAuthor(db, 999, { name: "x", name_alt: null }), lib.NotFound);
  await assert.rejects(lib.deleteAuthor(db, 999), lib.NotFound);
  await assert.rejects(lib.updateBook(db, 1, book({ author: { id: 999 } })), lib.NotFound);
});

test("a long excerpt with paragraphs comes back exactly", async () => {
  const para = "മഴ പെയ്തു. ".repeat(80).trim();
  const text = Array.from({ length: 12 }, () => para).join("\n\n");
  assert.ok(text.length > 8000);
  const e = await lib.createExcerpt(db, 1, { text, page: null, note: null });
  const detail = await lib.getBook(db, 1);
  assert.equal(detail.excerpts.find((x) => x.id === e.id)?.text, text);
});

test("excerpt create, update and delete", async () => {
  const e = await lib.createExcerpt(db, 1, { text: "ഒന്ന്", page: 12, note: "കുറിപ്പ്" });
  assert.deepEqual({ ...e, id: 0 }, { id: 0, book_id: 1, text: "ഒന്ന്", page: 12, note: "കുറിപ്പ്" });
  const u = await lib.updateExcerpt(db, e.id, { text: "രണ്ട്", page: null, note: null });
  assert.equal(u.text, "രണ്ട്");
  await lib.deleteExcerpt(db, e.id);
  assert.equal((await lib.getBook(db, 1)).excerpts.length, 3);
});

test("updateAuthor changes the names", async () => {
  const a = await lib.updateAuthor(db, 1, { name: "പുതിയ പേര്", name_alt: null });
  assert.deepEqual(a, { id: 1, name: "പുതിയ പേര്", name_alt: null });
});

test("a book with no reading date stores nulls", async () => {
  const { book: b } = await lib.updateBook(db, 1, book({ period: { kind: "none" }, read_label: null }));
  assert.equal(b.read_lower, null);
  assert.equal(b.read_upper, null);
  assert.equal(b.read_precision, null);
  assert.equal(b.read_label, null);
});

test("books list newest read first, undated last", async () => {
  await lib.createBook(db, book({ title: "പഴയത്", period: { kind: "year", year: 2020 }, read_label: "2020" }));
  await lib.createBook(db, book({ title: "തീയതിയില്ല", period: { kind: "none" }, read_label: null }));
  const titles = (await lib.listBooks(db)).map((b) => b.title);
  assert.deepEqual(titles, ["മഴയുടെ പുസ്തകം", "പഴയത്", "തീയതിയില്ല"]);
  const authors = await lib.listAuthors(db);
  assert.equal(authors[0].book_count, 3);
});

test("deleteBook reports the author only when it was their last book", async () => {
  const other = await lib.createBook(db, book({ title: "രണ്ടാമത്തേത്" }));
  assert.equal((await lib.deleteBook(db, other.id)).orphanedAuthor, null);
  assert.deepEqual((await lib.deleteBook(db, 1)).orphanedAuthor,
    { id: 1, name: "പരീക്ഷണ എഴുത്തുകാരി", name_alt: "Test Author" });
});
