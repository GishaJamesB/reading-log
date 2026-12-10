import { test } from "node:test";
import assert from "node:assert/strict";
import { initialState, newAuthorFrom, toInput, withPeriod, type BookFormState } from "../web/src/library/book-form-state.ts";
import type { BookSummary } from "../src/shared/types.ts";

const stored = (over: Partial<BookSummary> = {}): BookSummary => ({
  id: 1, title: "മഴയുടെ പുസ്തകം", title_alt: "Mazhayude Pusthakam",
  author: { id: 1, name: "പരീക്ഷണ എഴുത്തുകാരി", name_alt: null },
  read_lower: "2026-09-01", read_upper: "2026-09-30", read_precision: "period", read_label: "Sept 2026",
  excerpt_count: 0, ...over,
});

test("a new book starts with no date and no label", () => {
  const s = initialState(null);
  assert.deepEqual(s.period, { kind: "none" });
  assert.equal(s.label, "");
  assert.equal(s.author, null);
  assert.equal(s.oneDayShort, false);
});

test("a stored range one day short of a month opens as that month", () => {
  const s = initialState(stored());
  assert.deepEqual(s.period, { kind: "month", year: 2026, month: 9 });
  assert.equal(s.oneDayShort, true);
  assert.equal(s.label, "Sept 2026");
  assert.deepEqual(s.author, { id: 1, label: "പരീക്ഷണ എഴുത്തുകാരി" });
  assert.equal(s.title_alt, "Mazhayude Pusthakam");
});

test("the label follows the period until the user edits it", () => {
  const base: BookFormState = { ...initialState(stored()), label: "Sept 2026", labelDefault: "Sept 2026" };
  const next = withPeriod(base, { kind: "month", year: 2026, month: 10 });
  assert.equal(next.label, "Oct 2026");
  assert.equal(next.labelDefault, "Oct 2026");
  assert.equal(withPeriod({ ...base, label: "My label" }, { kind: "month", year: 2026, month: 10 }).label, "My label");
  assert.equal(withPeriod(base, { kind: "none" }).label, "");
});

test("toInput reports the first missing field", () => {
  assert.equal((toInput({ ...initialState(null), title: "  " }) as { field: string }).field, "title");
  assert.equal((toInput({ ...initialState(null), title: "x", author: null }) as { field: string }).field, "author");
  const badDate = withPeriod({ ...initialState(null), title: "x", author: { id: 1, label: "a" } }, { kind: "day", date: "2026-02-30" });
  assert.equal((toInput(badDate) as { field: string }).field, "period");
  const noName = { ...initialState(null), title: "x", author: { new: { name: " ", name_alt: "" } } };
  assert.equal((toInput(noName) as { field: string }).field, "author");
});

test("toInput builds the request from a valid form", () => {
  const s = withPeriod({ ...initialState(null), title: " മഴ ", author: { id: 1, label: "a" } }, { kind: "month", year: 2026, month: 9 });
  assert.deepEqual(toInput(s), {
    title: "മഴ", title_alt: null, author: { id: 1 }, period: { kind: "month", year: 2026, month: 9 }, read_label: "Sept 2026",
  });
  const n = { ...s, author: { new: { name: " പുതിയ ", name_alt: "" } }, label: "  " };
  assert.deepEqual(toInput(n), {
    title: "മഴ", title_alt: null, author: { new: { name: "പുതിയ", name_alt: null } },
    period: { kind: "month", year: 2026, month: 9 }, read_label: null,
  });
});

test("an English title alone is enough, and is saved as the title", () => {
  const s = { ...initialState(null), title_alt: " Rain Ledger ", author: { id: 1, label: "a" } };
  const input = toInput(s) as { title: string; title_alt: string | null };
  assert.equal(input.title, "Rain Ledger");
  assert.equal(input.title_alt, null);
  const none = toInput({ ...initialState(null), author: { id: 1, label: "a" } }) as { field: string; error: string };
  assert.equal(none.field, "title");
  assert.equal(none.error, "Enter a title");
});

test("a book saved with only an English title opens with it in the English box", () => {
  const s = initialState(stored({ title: "Rain Ledger", title_alt: null }));
  assert.equal(s.title, "");
  assert.equal(s.title_alt, "Rain Ledger");
  assert.equal((toInput(s) as { title: string }).title, "Rain Ledger");
});

test("a new author with only an English name is saved under that name", () => {
  const s = { ...initialState(null), title: "x", author: { new: { name: "", name_alt: " Mira Testwood " } } };
  assert.deepEqual((toInput(s) as { author: unknown }).author, { new: { name: "Mira Testwood", name_alt: null } });
});

const authors = [
  { id: 7, name: "മീര പരീക്ഷണം", name_alt: "Mira Testwood" },
  { id: 8, name: "Olan Placeholder", name_alt: null },
];

test("a typed author name that matches an existing author uses that author", () => {
  const s = { ...initialState(null), title: "x", authorQuery: " MIRA TESTWOOD " };
  assert.deepEqual((toInput(s, authors) as { author: unknown }).author, { id: 7 });
  const s2 = { ...s, authorQuery: "olan placeholder" };
  assert.deepEqual((toInput(s2, authors) as { author: unknown }).author, { id: 8 });
});

test("a typed author name that matches no one becomes a new author", () => {
  const s = { ...initialState(null), title: "x", authorQuery: " Ira Newname " };
  assert.deepEqual((toInput(s, authors) as { author: unknown }).author, { new: { name: "Ira Newname", name_alt: null } });
  const empty = { ...initialState(null), title: "x", authorQuery: "  " };
  assert.equal((toInput(empty, authors) as { field: string }).field, "author");
});

test("a new author's typed name goes in the box for its script", () => {
  assert.deepEqual(newAuthorFrom("Ira Newname"), { new: { name: "", name_alt: "Ira Newname" } });
  assert.deepEqual(newAuthorFrom("പുതിയ"), { new: { name: "പുതിയ", name_alt: "" } });
});
