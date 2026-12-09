import { test } from "node:test";
import assert from "node:assert/strict";
import { filterAuthors, filterBooks } from "../web/src/library/filter.ts";
import type { BookSummary } from "../src/shared/types.ts";

const books: BookSummary[] = [{
  id: 1, title: "മഴയുടെ പുസ്തകം", title_alt: "Mazhayude Pusthakam",
  author: { id: 1, name: "പരീക്ഷണ എഴുത്തുകാരി", name_alt: "Test Author" },
  read_lower: "2026-09-01", read_upper: "2026-10-01", read_precision: "month", read_label: "Sept 2026", excerpt_count: 3,
}, {
  id: 2, title: "മറ്റൊന്ന്", title_alt: null,
  author: { id: 2, name: "വേറൊരാൾ", name_alt: null },
  read_lower: null, read_upper: null, read_precision: null, read_label: null, excerpt_count: 0,
}];

test("filterBooks matches title, English title and author names, any case", () => {
  assert.deepEqual(filterBooks(books, "mazha").map((b) => b.id), [1]);
  assert.deepEqual(filterBooks(books, "എഴുത്ത").map((b) => b.id), [1]);
  assert.deepEqual(filterBooks(books, "TEST author").map((b) => b.id), [1]);
  assert.deepEqual(filterBooks(books, "മറ്റ").map((b) => b.id), [2]);
});

test("filterBooks with no query returns all, with no match returns none", () => {
  assert.equal(filterBooks(books, "  ").length, 2);
  assert.equal(filterBooks(books, "zzz").length, 0);
});

test("filterBooks treats old-style chillu letters like the new ones", () => {
  assert.deepEqual(filterBooks(books, "വേറൊരാ" + "ള്‍").map((b) => b.id), [2]);
});

test("filterAuthors matches either name, and lists all for an empty query", () => {
  const authors = books.map((b) => ({ ...b.author, book_count: 1 }));
  assert.deepEqual(filterAuthors(authors, "test").map((a) => a.id), [1]);
  assert.deepEqual(filterAuthors(authors, "വേറ").map((a) => a.id), [2]);
  assert.equal(filterAuthors(authors, "").length, 2);
});
