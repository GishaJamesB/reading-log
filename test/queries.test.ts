// Integration tests against the test database filled from test/fixture.sql.
import "./helpers/use-test-db.ts";
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createPool } from "../src/db.ts";
import { getBook, listBooks, searchAuthors, searchExcerpts } from "../src/queries.ts";

const pool = createPool();
after(() => pool.end());

describe("searchExcerpts", () => {
  it("finds an exact Malayalam word", async () => {
    const r = await searchExcerpts(pool, { query: "തിരഞ്ഞെടുപ്പ്" });
    assert.deepEqual(r.map((x) => x.id), [3]);
    assert.equal(r[0].match, "exact");
    assert.equal(r[0].book.title_alt, "Mazhayude Pusthakam");
    assert.equal(r[0].author.name_alt, "Test Author");
  });

  it("finds a misspelt word by similarity", async () => {
    const r = await searchExcerpts(pool, { query: "തെരഞ്ഞെടുപ്പ്" });
    assert.deepEqual(r.map((x) => x.id), [3]);
    assert.equal(r[0].match, "similar");
  });

  it("normalises the old chillu encoding in the query", async () => {
    const oldForm = "ഗോപാലന്‍"; // ഗോപാലന്‍
    const r = await searchExcerpts(pool, { query: oldForm });
    assert.deepEqual(r.map((x) => x.id), [3]);
  });

  it("finds words that are not adjacent", async () => {
    const r = await searchExcerpts(pool, { query: "മീൻ രാഷ്ട്രീയം" });
    assert.deepEqual(r.map((x) => x.id), [3]);
    assert.equal(r[0].match, "words");
  });

  it("ranks exact matches first and respects limit", async () => {
    const r = await searchExcerpts(pool, { query: "അമ്മു", limit: 2 });
    assert.equal(r.length, 2);
    assert.ok(r.every((x) => x.match === "exact"));
  });

  it("filters by author, in either script", async () => {
    assert.equal((await searchExcerpts(pool, { query: "അമ്മു", author: "Test Author" })).length, 3);
    assert.equal((await searchExcerpts(pool, { query: "അമ്മു", author: "എഴുത്തുകാരി" })).length, 3);
    assert.equal((await searchExcerpts(pool, { query: "അമ്മു", author: "Nobody Else" })).length, 0);
  });

  it("filters by book title", async () => {
    assert.equal((await searchExcerpts(pool, { query: "അമ്മു", book: "Mazhayude" })).length, 3);
    assert.equal((await searchExcerpts(pool, { query: "അമ്മു", book: "Another Book" })).length, 0);
  });

  it("returns nothing for unrelated text", async () => {
    assert.deepEqual(await searchExcerpts(pool, { query: "zzqxw" }), []);
  });
});

describe("listBooks", () => {
  it("lists all books with read dates and excerpt counts", async () => {
    const r = await listBooks(pool, {});
    assert.equal(r.length, 1);
    assert.equal(r[0].read_label, "Sept 2026");
    assert.equal(r[0].read_from, "2026-09-01");
    assert.equal(r[0].read_until, "2026-09-30");
    assert.equal(r[0].excerpt_count, 3);
  });

  it("filters by year read", async () => {
    assert.equal((await listBooks(pool, { year: 2026 })).length, 1);
    assert.equal((await listBooks(pool, { year: 2025 })).length, 0);
  });

  it("filters by date range overlap", async () => {
    assert.equal((await listBooks(pool, { from: "2026-09-15", to: "2026-10-15" })).length, 1);
    assert.equal((await listBooks(pool, { from: "2026-10-01" })).length, 0);
  });

  it("filters by author and title", async () => {
    assert.equal((await listBooks(pool, { author: "test author" })).length, 1);
    assert.equal((await listBooks(pool, { title: "മഴ" })).length, 1);
    assert.equal((await listBooks(pool, { title: "Another Book" })).length, 0);
  });
});

describe("getBook", () => {
  it("gets a book by id with all its excerpts", async () => {
    const r = await getBook(pool, { id: 1 });
    assert.ok(r);
    assert.equal(r.book.title_alt, "Mazhayude Pusthakam");
    assert.deepEqual(r.excerpts.map((e) => e.id).sort(), [1, 2, 3]);
  });

  it("gets a book by approximate title", async () => {
    const r = await getBook(pool, { title: "mazhayude" });
    assert.equal(r?.book.id, 1);
  });

  it("returns null for an unknown book", async () => {
    assert.equal(await getBook(pool, { id: 999999 }), null);
  });
});

describe("searchAuthors", () => {
  it("finds authors by either name, with their books", async () => {
    const r = await searchAuthors(pool, { name: "Test" });
    assert.equal(r.length, 1);
    assert.equal(r[0].name, "പരീക്ഷണ എഴുത്തുകാരി");
    assert.deepEqual(r[0].books.map((b) => b.id), [1]);
  });

  it("lists every author when no name is given", async () => {
    assert.equal((await searchAuthors(pool, {})).length, 1);
  });
});

describe("connection", () => {
  it("is read-only", async () => {
    await assert.rejects(
      pool.query("INSERT INTO authors (name) VALUES ('should not be written')"),
      /read-only transaction/,
    );
  });
});
