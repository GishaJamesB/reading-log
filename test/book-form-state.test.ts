import { test } from "node:test";
import assert from "node:assert/strict";
import { initialState, toInput, withPeriod, type BookFormState } from "../web/src/library/book-form-state.ts";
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
