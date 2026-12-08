import type { Db } from "./db.ts";

// Every user-supplied term goes through public.ml_normalize(), the same function
// the insert triggers apply to stored text, so either chillu encoding matches.
// A term "matches" a field when it is a substring (case-insensitive) or a close
// fuzzy match to some part of it (pg_trgm word similarity, threshold 0.6).
const matches = (field: string, param: string) =>
  `(strpos(lower(${field}), lower(public.ml_normalize(${param}))) > 0
    OR public.ml_normalize(${param}) <% ${field})`;

const authorName = `(a.name || ' ' || coalesce(a.name_alt, ''))`;
const bookTitle = `(b.title || ' ' || coalesce(b.title_alt, ''))`;

export interface BookRef { id: number; title: string; title_alt: string | null }
export interface AuthorRef { id: number; name: string; name_alt: string | null }

export interface ExcerptHit {
  id: number;
  text: string;
  page: number | null;
  note: string | null;
  match: "exact" | "words" | "similar";
  book: BookRef;
  author: AuthorRef;
}

export async function searchExcerpts(
  db: Db,
  p: { query: string; author?: string; book?: string; limit?: number },
): Promise<ExcerptHit[]> {
  const { rows } = await db.query(
    `WITH q AS (
       SELECT public.ml_normalize($1) AS q,
              websearch_to_tsquery(
                CASE public.detect_lang($1) WHEN 'ml' THEN 'simple' ELSE 'english' END::regconfig,
                public.ml_normalize($1)) AS tsq
     ), hits AS (
       SELECT e.*, b.title, b.title_alt, a.id AS author_id, a.name, a.name_alt,
              strpos(lower(e.text || ' ' || coalesce(e.note, '')), lower(q.q)) > 0 AS exact,
              e.search @@ q.tsq AS words,
              ts_rank(e.search, q.tsq) AS rank,
              word_similarity(q.q, e.text) AS sim
       FROM excerpts e
       JOIN books b ON b.id = e.book_id
       JOIN authors a ON a.id = b.author_id
       CROSS JOIN q
       WHERE ($2::text IS NULL OR ${matches(authorName, "$2")})
         AND ($3::text IS NULL OR ${matches(bookTitle, "$3")})
     )
     SELECT id, text, page, note, book_id, title, title_alt, author_id, name, name_alt,
            CASE WHEN exact THEN 'exact' WHEN words THEN 'words' ELSE 'similar' END AS match
     FROM hits, q
     WHERE exact OR words OR q.q <% text
     ORDER BY exact DESC, words DESC, rank DESC, sim DESC, id
     LIMIT $4`,
    [p.query, p.author ?? null, p.book ?? null, p.limit ?? 10],
  );
  return rows.map((r) => ({
    id: r.id,
    text: r.text,
    page: r.page,
    note: r.note,
    match: r.match,
    book: { id: r.book_id, title: r.title, title_alt: r.title_alt },
    author: { id: r.author_id, name: r.name, name_alt: r.name_alt },
  }));
}

export interface BookSummary extends BookRef {
  author: AuthorRef;
  read_label: string | null;
  read_from: string | null;
  read_until: string | null;
  read_precision: string | null;
  excerpt_count: number;
}

const bookSummarySql = `
  SELECT b.id, b.title, b.title_alt, b.read_label, b.read_precision,
         lower(b.read_period)::text AS read_from,
         (upper(b.read_period) - 1)::text AS read_until,
         a.id AS author_id, a.name, a.name_alt,
         (SELECT count(*) FROM excerpts e WHERE e.book_id = b.id) AS excerpt_count
  FROM books b JOIN authors a ON a.id = b.author_id`;

const toBookSummary = (r: any): BookSummary => ({
  id: r.id,
  title: r.title,
  title_alt: r.title_alt,
  author: { id: r.author_id, name: r.name, name_alt: r.name_alt },
  read_label: r.read_label,
  read_from: r.read_from,
  read_until: r.read_until,
  read_precision: r.read_precision,
  excerpt_count: r.excerpt_count,
});

export async function listBooks(
  db: Db,
  p: { author?: string; title?: string; year?: number; from?: string; to?: string; limit?: number },
): Promise<BookSummary[]> {
  const from = p.year ? `${p.year}-01-01` : p.from ?? null;
  const to = p.year ? `${p.year}-12-31` : p.to ?? null;
  const { rows } = await db.query(
    `${bookSummarySql}
     WHERE ($1::text IS NULL OR ${matches(authorName, "$1")})
       AND ($2::text IS NULL OR ${matches(bookTitle, "$2")})
       AND ($3::date IS NULL AND $4::date IS NULL
            OR b.read_period && daterange($3::date, $4::date, '[]'))
     ORDER BY lower(b.read_period) DESC NULLS LAST, b.title
     LIMIT $5`,
    [p.author ?? null, p.title ?? null, from, to, p.limit ?? 50],
  );
  return rows.map(toBookSummary);
}

export interface BookDetail {
  book: BookSummary;
  excerpts: { id: number; text: string; page: number | null; note: string | null }[];
  other_matches: BookRef[];
}

export async function getBook(
  db: Db,
  p: { id?: number; title?: string },
): Promise<BookDetail | null> {
  const { rows } = p.id !== undefined
    ? await db.query(`${bookSummarySql} WHERE b.id = $1`, [p.id])
    : await db.query(
        `${bookSummarySql}
         WHERE ${matches(bookTitle, "$1")}
         ORDER BY strpos(lower(${bookTitle}), lower(public.ml_normalize($1))) > 0 DESC,
                  word_similarity(public.ml_normalize($1), ${bookTitle}) DESC, b.id
         LIMIT 6`,
        [p.title ?? ""],
      );
  if (rows.length === 0) return null;
  const [first, ...rest] = rows.map(toBookSummary);
  const ex = await db.query(
    `SELECT id, text, page, note FROM excerpts WHERE book_id = $1 ORDER BY page NULLS LAST, id`,
    [first.id],
  );
  return {
    book: first,
    excerpts: ex.rows,
    other_matches: rest.map(({ id, title, title_alt }) => ({ id, title, title_alt })),
  };
}

export interface AuthorWithBooks extends AuthorRef {
  books: (BookRef & { read_label: string | null })[];
}

export async function searchAuthors(db: Db, p: { name?: string; limit?: number }): Promise<AuthorWithBooks[]> {
  const { rows } = await db.query(
    `SELECT a.id, a.name, a.name_alt,
            coalesce(json_agg(json_build_object(
              'id', b.id, 'title', b.title, 'title_alt', b.title_alt, 'read_label', b.read_label)
              ORDER BY lower(b.read_period) DESC NULLS LAST, b.id)
              FILTER (WHERE b.id IS NOT NULL), '[]') AS books
     FROM authors a LEFT JOIN books b ON b.author_id = a.id
     WHERE $1::text IS NULL OR ${matches(authorName, "$1")}
     GROUP BY a.id
     ORDER BY a.name
     LIMIT $2`,
    [p.name ?? null, p.limit ?? 50],
  );
  return rows;
}
