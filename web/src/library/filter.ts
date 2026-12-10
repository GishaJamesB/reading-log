import type { Author, BookSummary } from "../../../src/shared/types.ts";

// Old-style chillu (consonant + virama + ZWJ) → the atomic chillu letter, as
// the database's ml_normalize() does, so either spelling finds the book.
const CHILLU: Record<string, string> = {
  "ണ": "ൺ", "ന": "ൻ", "ര": "ർ", "ല": "ൽ", "ള": "ൾ", "ക": "ൿ",
};
export const fold = (s: string) =>
  s.normalize("NFC").replace(/([ണനരലളക])്‍/g, (_, c: string) => CHILLU[c])
    .toLowerCase();

/** Books whose title, English title, author or author's English name contain the query. */
export function filterBooks(books: BookSummary[], query: string): BookSummary[] {
  const q = fold(query.trim());
  if (!q) return books;
  return books.filter((b) =>
    [b.title, b.title_alt, b.author.name, b.author.name_alt].some((f) => f && fold(f).includes(q)));
}

/** Authors whose name or English name contains the query. */
export function filterAuthors<A extends Author>(authors: A[], query: string): A[] {
  const q = fold(query.trim());
  if (!q) return authors;
  return authors.filter((a) => [a.name, a.name_alt].some((f) => f && fold(f).includes(q)));
}
