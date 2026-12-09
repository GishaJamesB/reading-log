// When a book was read, as the user enters it, and how that becomes the stored
// daterange [lower, upperExclusive) with a precision and a label. Shared by the
// API (to store) and the browser (to preview), so both agree.
// Dates are "YYYY-MM-DD" strings; all math is done in UTC.

export type Precision = "day" | "month" | "year" | "period";

export type ReadPeriodInput =
  | { kind: "none" }
  | { kind: "day"; date: string }
  | { kind: "month"; year: number; month: number } // month 1–12
  | { kind: "year"; year: number }
  | { kind: "range"; from: string; to: string }; // to is inclusive

export interface StoredPeriod {
  lower: string | null;
  upperExclusive: string | null;
  precision: Precision | null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];
const MIN_YEAR = 1900;
const MAX_YEAR = 2100;

interface Ymd { y: number; m: number; d: number } // m is 1–12

function parse(date: string): Ymd | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  // Valid only if it survives a round trip through a real date (no 30 Feb).
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null;
  return { y, m, d };
}

function format({ y, m, d }: Ymd): string {
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function addDays(date: string, days: number): string {
  const p = parse(date)!;
  const t = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
  return format({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() });
}

function firstOfMonth(y: number, m: number): string {
  const t = new Date(Date.UTC(y, m - 1, 1));
  return format({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: 1 });
}

const yearOk = (y: number) => Number.isInteger(y) && y >= MIN_YEAR && y <= MAX_YEAR;

/** An error message for the user, or null when the input is usable. */
export function validatePeriod(input: ReadPeriodInput): string | null {
  const yearMsg = `Year must be between ${MIN_YEAR} and ${MAX_YEAR}`;
  switch (input.kind) {
    case "none":
      return null;
    case "day": {
      const p = parse(input.date);
      if (!p) return "Not a real date";
      return yearOk(p.y) ? null : yearMsg;
    }
    case "month":
      if (!Number.isInteger(input.month) || input.month < 1 || input.month > 12) return "Month must be 1–12";
      return yearOk(input.year) ? null : yearMsg;
    case "year":
      return yearOk(input.year) ? null : yearMsg;
    case "range": {
      const from = parse(input.from);
      const to = parse(input.to);
      if (!from) return "The start date is not a real date";
      if (!to) return "The end date is not a real date";
      if (!yearOk(from.y) || !yearOk(to.y)) return yearMsg;
      return input.to < input.from ? "The end date is before the start date" : null;
    }
  }
}

/** The stored range for a valid input. */
export function toStored(input: ReadPeriodInput): StoredPeriod {
  switch (input.kind) {
    case "none":
      return { lower: null, upperExclusive: null, precision: null };
    case "day":
      return { lower: input.date, upperExclusive: addDays(input.date, 1), precision: "day" };
    case "month":
      return {
        lower: firstOfMonth(input.year, input.month),
        upperExclusive: firstOfMonth(input.year, input.month + 1),
        precision: "month",
      };
    case "year":
      return { lower: firstOfMonth(input.year, 1), upperExclusive: firstOfMonth(input.year + 1, 1), precision: "year" };
    case "range":
      return { lower: input.from, upperExclusive: addDays(input.to, 1), precision: "period" };
  }
}

/** "1 Jun – 15 Jul 2026", "1–30 Sept 2026", "12 Mar 2026" for inclusive days. */
function describeDays(fromDate: string, toDate: string): string {
  const a = parse(fromDate)!;
  const b = parse(toDate)!;
  if (fromDate === toDate) return `${a.d} ${MONTHS[a.m - 1]} ${a.y}`;
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d} ${MONTHS[a.m - 1]} ${a.y}`;
  if (a.y === b.y) return `${a.d} ${MONTHS[a.m - 1]} – ${b.d} ${MONTHS[b.m - 1]} ${a.y}`;
  return `${a.d} ${MONTHS[a.m - 1]} ${a.y} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
}

/** The exact days that will be stored, for the form's preview. */
export function describePeriod(input: ReadPeriodInput): string | null {
  if (validatePeriod(input)) return null;
  const s = toStored(input);
  if (!s.lower || !s.upperExclusive) return null;
  return describeDays(s.lower, addDays(s.upperExclusive, -1));
}

/** The label suggested for an input; null when there is no date or it is not valid yet. */
export function defaultLabel(input: ReadPeriodInput): string | null {
  if (validatePeriod(input)) return null;
  switch (input.kind) {
    case "none":
      return null;
    case "day":
      return describeDays(input.date, input.date);
    case "month":
      return `${MONTHS[input.month - 1]} ${input.year}`;
    case "year":
      return String(input.year);
    case "range": {
      const a = parse(input.from)!;
      const b = parse(input.to)!;
      const wholeMonths = a.d === 1 && addDays(input.to, 1) === firstOfMonth(b.y, b.m + 1);
      if (!wholeMonths) return describeDays(input.from, input.to);
      if (a.y === b.y && a.m === b.m) return `${MONTHS[a.m - 1]} ${a.y}`;
      if (a.y === b.y) return `${MONTHS[a.m - 1]}–${MONTHS[b.m - 1]} ${a.y}`;
      return `${MONTHS[a.m - 1]} ${a.y}–${MONTHS[b.m - 1]} ${b.y}`;
    }
  }
}

/**
 * The form input for a stored range. A range that stops one day before the
 * end of a calendar month or year opens as that month or year, flagged
 * oneDayShort so the form can say saving will store the whole of it.
 */
export function fromStored(
  lower: string | null,
  upperExclusive: string | null,
): { input: ReadPeriodInput; oneDayShort: boolean } {
  if (!lower || !upperExclusive) return { input: { kind: "none" }, oneDayShort: false };
  const a = parse(lower)!;
  if (upperExclusive === addDays(lower, 1)) return { input: { kind: "day", date: lower }, oneDayShort: false };
  if (a.d === 1) {
    const nextMonth = firstOfMonth(a.y, a.m + 1);
    const month = { kind: "month" as const, year: a.y, month: a.m };
    if (upperExclusive === nextMonth) return { input: month, oneDayShort: false };
    if (a.m === 1) {
      const nextYear = firstOfMonth(a.y + 1, 1);
      if (upperExclusive === nextYear) return { input: { kind: "year", year: a.y }, oneDayShort: false };
      if (upperExclusive === addDays(nextYear, -1)) return { input: { kind: "year", year: a.y }, oneDayShort: true };
    }
    if (upperExclusive === addDays(nextMonth, -1)) return { input: month, oneDayShort: true };
  }
  return { input: { kind: "range", from: lower, to: addDays(upperExclusive, -1) }, oneDayShort: false };
}

/** The label after the period changes: follows the default unless the user typed their own. */
export function nextLabel(current: string, previousDefault: string, newDefault: string): string {
  return current === previousDefault ? newDefault : current;
}
