// The book form's state and its rules, kept free of React so they can be tested.
import { defaultLabel, fromStored, nextLabel, validatePeriod, type ReadPeriodInput } from "../../../src/shared/read-period.ts";
import type { BookInput, BookSummary } from "../../../src/shared/types.ts";

export interface BookFormState {
  title: string;
  title_alt: string;
  author: { id: number; label: string } | { new: { name: string; name_alt: string } } | null;
  period: ReadPeriodInput;
  label: string;
  labelDefault: string; // what the label would be if the user never typed one
  oneDayShort: boolean; // the stored range ends a day before the month or year it opens as
}

export function initialState(book: BookSummary | null): BookFormState {
  if (!book) {
    return { title: "", title_alt: "", author: null, period: { kind: "none" }, label: "", labelDefault: "", oneDayShort: false };
  }
  const { input, oneDayShort } = fromStored(book.read_lower, book.read_upper);
  return {
    title: book.title,
    title_alt: book.title_alt ?? "",
    author: { id: book.author.id, label: book.author.name },
    period: input,
    label: book.read_label ?? "",
    labelDefault: defaultLabel(input) ?? "",
    oneDayShort,
  };
}

/** A new period; the label moves with it unless the user typed their own. */
export function withPeriod(s: BookFormState, period: ReadPeriodInput): BookFormState {
  const newDefault = defaultLabel(period) ?? "";
  return { ...s, period, label: nextLabel(s.label, s.labelDefault, newDefault), labelDefault: newDefault };
}

export function toInput(s: BookFormState): BookInput | { error: string; field: string } {
  const title = s.title.trim();
  if (!title) return { error: "Title is required", field: "title" };
  if (!s.author) return { error: "Choose an author", field: "author" };
  if ("new" in s.author && !s.author.new.name.trim()) return { error: "The new author needs a name", field: "author" };
  const problem = validatePeriod(s.period);
  if (problem) return { error: problem, field: "period" };
  return {
    title,
    title_alt: s.title_alt.trim() || null,
    author: "id" in s.author
      ? { id: s.author.id }
      : { new: { name: s.author.new.name.trim(), name_alt: s.author.new.name_alt.trim() || null } },
    period: s.period,
    read_label: s.period.kind === "none" ? null : s.label.trim() || null,
  };
}
