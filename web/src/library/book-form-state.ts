// The book form's state and its rules, kept free of React so they can be tested.
import { defaultLabel, fromStored, nextLabel, validatePeriod, type ReadPeriodInput } from "../../../src/shared/read-period.ts";
import type { Author, BookInput, BookSummary } from "../../../src/shared/types.ts";
import { fold } from "./filter.ts";

export interface BookFormState {
  title: string;
  title_alt: string;
  author: { id: number; label: string } | { new: { name: string; name_alt: string } } | null;
  authorQuery: string; // what is typed in the author search box, used when no author was picked
  period: ReadPeriodInput;
  label: string;
  labelDefault: string; // what the label would be if the user never typed one
  oneDayShort: boolean; // the stored range ends a day before the month or year it opens as
}

export function initialState(book: BookSummary | null): BookFormState {
  if (!book) {
    return { title: "", title_alt: "", author: null, authorQuery: "", period: { kind: "none" }, label: "", labelDefault: "", oneDayShort: false };
  }
  const { input, oneDayShort } = fromStored(book.read_lower, book.read_upper);
  const names = toBoxes(book.title, book.title_alt);
  return {
    title: names.native,
    title_alt: names.alt,
    author: { id: book.author.id, label: book.author.name },
    authorQuery: "",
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

const MALAYALAM = /[\u0D00-\u0D7F]/;

/** A stored name and its alternative, as the two form boxes show them: Malayalam first, English second. */
export function toBoxes(name: string, alt: string | null): { native: string; alt: string } {
  return !alt && !MALAYALAM.test(name) ? { native: "", alt: name } : { native: name, alt: alt ?? "" };
}

/** The two boxes as stored: the Malayalam one is the name when filled, otherwise the English one is. */
export function fromBoxes(native: string, alt: string): { name: string; alt: string | null } | null {
  const n = native.trim(), a = alt.trim();
  if (n) return { name: n, alt: a || null };
  return a ? { name: a, alt: null } : null;
}

/** A new author from what was typed in the search box, in the box for its script. */
export function newAuthorFrom(typed: string): { new: { name: string; name_alt: string } } {
  const t = typed.trim();
  return { new: MALAYALAM.test(t) ? { name: t, name_alt: "" } : { name: "", name_alt: t } };
}

/** The author picked, or else the one the typed text names exactly, or else a new author with that name. */
function resolveAuthor(s: BookFormState, authors: Author[]): BookFormState["author"] {
  if (s.author) return s.author;
  const q = fold(s.authorQuery.trim());
  if (!q) return null;
  const found = authors.find((a) => [a.name, a.name_alt].some((f) => f && fold(f.trim()) === q));
  return found ? { id: found.id, label: found.name } : newAuthorFrom(s.authorQuery);
}

export function toInput(s: BookFormState, authors: Author[] = []): BookInput | { error: string; field: string } {
  const title = fromBoxes(s.title, s.title_alt);
  if (!title) return { error: "Enter a title", field: "title" };
  const author = resolveAuthor(s, authors);
  if (!author) return { error: "Choose an author", field: "author" };
  const newName = "new" in author ? fromBoxes(author.new.name, author.new.name_alt) : null;
  if ("new" in author && !newName) return { error: "The new author needs a name", field: "author" };
  const problem = validatePeriod(s.period);
  if (problem) return { error: problem, field: "period" };
  return {
    title: title.name,
    title_alt: title.alt,
    author: "id" in author ? { id: author.id } : { new: { name: newName!.name, name_alt: newName!.alt } },
    period: s.period,
    read_label: s.period.kind === "none" ? null : s.label.trim() || null,
  };
}
