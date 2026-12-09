import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaultLabel, describePeriod, fromStored, nextLabel, toStored, validatePeriod,
} from "../src/shared/read-period.ts";

const range = (from: string, to: string) => ({ kind: "range" as const, from, to });

test("toStored turns each kind into a range with an exclusive end", () => {
  assert.deepEqual(toStored({ kind: "day", date: "2026-03-12" }),
    { lower: "2026-03-12", upperExclusive: "2026-03-13", precision: "day" });
  assert.deepEqual(toStored({ kind: "month", year: 2026, month: 9 }),
    { lower: "2026-09-01", upperExclusive: "2026-10-01", precision: "month" });
  assert.equal(toStored({ kind: "month", year: 2026, month: 12 }).upperExclusive, "2027-01-01");
  assert.deepEqual(toStored({ kind: "year", year: 2026 }),
    { lower: "2026-01-01", upperExclusive: "2027-01-01", precision: "year" });
  assert.deepEqual(toStored(range("2026-06-01", "2026-07-15")),
    { lower: "2026-06-01", upperExclusive: "2026-07-16", precision: "period" });
  assert.deepEqual(toStored({ kind: "none" }), { lower: null, upperExclusive: null, precision: null });
});

test("defaultLabel", () => {
  assert.equal(defaultLabel({ kind: "day", date: "2026-03-12" }), "12 Mar 2026");
  assert.equal(defaultLabel({ kind: "month", year: 2026, month: 9 }), "Sept 2026");
  assert.equal(defaultLabel({ kind: "year", year: 2026 }), "2026");
  assert.equal(defaultLabel(range("2026-01-01", "2026-03-31")), "Jan–Mar 2026");
  assert.equal(defaultLabel(range("2025-11-01", "2026-02-28")), "Nov 2025–Feb 2026");
  assert.equal(defaultLabel(range("2026-06-01", "2026-07-15")), "1 Jun – 15 Jul 2026");
  assert.equal(defaultLabel(range("2025-12-20", "2026-01-05")), "20 Dec 2025 – 5 Jan 2026");
  assert.equal(defaultLabel({ kind: "none" }), null);
});

test("describePeriod spells out the stored days", () => {
  assert.equal(describePeriod({ kind: "month", year: 2026, month: 9 }), "1–30 Sept 2026");
  assert.equal(describePeriod({ kind: "month", year: 2028, month: 2 }), "1–29 Feb 2028");
  assert.equal(describePeriod({ kind: "day", date: "2026-03-12" }), "12 Mar 2026");
  assert.equal(describePeriod({ kind: "year", year: 2026 }), "1 Jan – 31 Dec 2026");
  assert.equal(describePeriod(range("2026-06-01", "2026-07-15")), "1 Jun – 15 Jul 2026");
  assert.equal(describePeriod({ kind: "none" }), null);
});

test("validatePeriod rejects impossible dates", () => {
  assert.notEqual(validatePeriod({ kind: "day", date: "2026-02-30" }), null);
  assert.notEqual(validatePeriod({ kind: "day", date: "not a date" }), null);
  assert.notEqual(validatePeriod({ kind: "month", year: 2026, month: 13 }), null);
  assert.equal(validatePeriod(range("2026-07-15", "2026-06-01")), "The end date is before the start date");
  assert.notEqual(validatePeriod({ kind: "year", year: 1899 }), null);
  assert.equal(validatePeriod({ kind: "day", date: "2028-02-29" }), null);
  assert.equal(validatePeriod({ kind: "month", year: 2026, month: 9 }), null);
  assert.equal(validatePeriod(range("2026-06-01", "2026-06-01")), null);
  assert.equal(validatePeriod({ kind: "none" }), null);
});

test("fromStored finds the kind, including a range one day short", () => {
  assert.deepEqual(fromStored("2026-09-01", "2026-10-01"),
    { input: { kind: "month", year: 2026, month: 9 }, oneDayShort: false });
  assert.deepEqual(fromStored("2026-09-01", "2026-09-30"),
    { input: { kind: "month", year: 2026, month: 9 }, oneDayShort: true });
  assert.deepEqual(fromStored("2026-01-01", "2026-12-31"),
    { input: { kind: "year", year: 2026 }, oneDayShort: true });
  assert.deepEqual(fromStored("2026-03-12", "2026-03-13"),
    { input: { kind: "day", date: "2026-03-12" }, oneDayShort: false });
  assert.deepEqual(fromStored("2026-01-01", "2027-01-01"),
    { input: { kind: "year", year: 2026 }, oneDayShort: false });
  assert.deepEqual(fromStored("2026-06-01", "2026-07-16"),
    { input: range("2026-06-01", "2026-07-15"), oneDayShort: false });
  assert.deepEqual(fromStored(null, null), { input: { kind: "none" }, oneDayShort: false });
});

test("nextLabel follows the default until the user changes it", () => {
  assert.equal(nextLabel("Sept 2026", "Sept 2026", "Oct 2026"), "Oct 2026");
  assert.equal(nextLabel("My label", "Sept 2026", "Oct 2026"), "My label");
});

test("defaultLabel and describePeriod give null for an input that is not valid yet", () => {
  for (const bad of [
    { kind: "day" as const, date: "2026-02-30" },
    { kind: "day" as const, date: "" },
    { kind: "month" as const, year: 2026, month: 13 },
    range("2026-07-15", "2026-06-01"),
    range("", "2026-06-01"),
  ]) {
    assert.equal(defaultLabel(bad), null, JSON.stringify(bad));
    assert.equal(describePeriod(bad), null, JSON.stringify(bad));
  }
});
