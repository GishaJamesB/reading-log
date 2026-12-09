// What the Library screen changes: authors, books and excerpts. Every function
// takes the writable pool from createWriterPool(); the MCP server never sees it.
import type pg from "pg";
import { toStored } from "./shared/read-period.ts";
import type {
  Author, AuthorWithCount, BookDetail, BookInput, BookSummary, Excerpt, ExcerptInput,
} from "./shared/types.ts";

export class NotFound extends Error {
  constructor() { super("This item no longer exists"); }
}
/** A change the data does not allow; the message is shown to the user. */
export class Conflict extends Error {}

type Db = pg.Pool | pg.PoolClient;

const BOOK_SELECT = `
  SELECT b.id, b.title, b.title_alt,
         lower(b.read_period)::text AS read_lower, upper(b.read_period)::text AS read_upper,
         b.read_precision, b.read_label,
         a.id AS author_id, a.name AS author_name, a.name_alt AS author_name_alt,
         (SELECT count(*) FROM excerpts e WHERE e.book_id = b.id)::int AS excerpt_count
  FROM books b JOIN authors a ON a.id = b.author_id`;

function toBook(r: Record<string, any>): BookSummary {
  return {
    id: r.id, title: r.title, title_alt: r.title_alt,
    author: { id: r.author_id, name: r.author_name, name_alt: r.author_name_alt },
    read_lower: r.read_lower, read_upper: r.read_upper,
    read_precision: r.read_precision, read_label: r.read_label,
    excerpt_count: r.excerpt_count,
  };
}

const EXCERPT_COLS = "id, book_id, text, page, note";

async function inTransaction<T>(pool: pg.Pool, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const result = await fn(c);
    await c.query("COMMIT");
    return result;
  } catch (err) {
    await c.query("ROLLBACK");
    throw err;
  } finally {
    c.release();
  }
}

/** Turns the database's unique-name error into a message for the user. */
function duplicateAuthor(err: unknown): never {
  const e = err as { code?: string; table?: string };
  if (e.code === "23505" && e.table === "authors") throw new Conflict("An author with this name already exists");
  throw err;
}

async function bookById(db: Db, id: number): Promise<BookSummary> {
  const { rows } = await db.query(`${BOOK_SELECT} WHERE b.id = $1`, [id]);
  if (!rows[0]) throw new NotFound();
  return toBook(rows[0]);
}

/** The author, if they have no books left. */
async function bookless(db: Db, authorId: number): Promise<Author | null> {
  const { rows } = await db.query(`
    SELECT id, name, name_alt FROM authors a
    WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM books b WHERE b.author_id = a.id)`, [authorId]);
  return rows[0] ?? null;
}

export async function listBooks(db: Db): Promise<BookSummary[]> {
  const { rows } = await db.query(`${BOOK_SELECT} ORDER BY lower(b.read_period) DESC NULLS LAST, b.title, b.id`);
  return rows.map(toBook);
}

export async function getBook(db: Db, id: number): Promise<BookDetail> {
  const book = await bookById(db, id);
  const { rows } = await db.query(
    `SELECT ${EXCERPT_COLS} FROM excerpts WHERE book_id = $1 ORDER BY page NULLS LAST, id`, [id]);
  return { book, excerpts: rows };
}

export async function listAuthors(db: Db): Promise<AuthorWithCount[]> {
  const { rows } = await db.query(`
    SELECT a.id, a.name, a.name_alt, (SELECT count(*) FROM books b WHERE b.author_id = a.id)::int AS book_count
    FROM authors a ORDER BY a.name, a.id`);
  return rows;
}

/** The author id for a book's input, creating a new author when asked. */
async function resolveAuthor(c: pg.PoolClient, author: BookInput["author"]): Promise<number> {
  if ("id" in author) {
    const { rowCount } = await c.query("SELECT 1 FROM authors WHERE id = $1", [author.id]);
    if (!rowCount) throw new NotFound();
    return author.id;
  }
  try {
    const { rows } = await c.query(
      "INSERT INTO authors (name, name_alt) VALUES ($1, $2) RETURNING id", [author.new.name, author.new.name_alt]);
    return rows[0].id;
  } catch (err) {
    duplicateAuthor(err);
  }
}

function bookParams(input: BookInput, authorId: number) {
  const s = toStored(input.period);
  return [authorId, input.title, input.title_alt, s.lower, s.upperExclusive, s.precision, input.read_label];
}
const PERIOD = "CASE WHEN $4::date IS NULL THEN NULL ELSE daterange($4::date, $5::date, '[)') END";

export async function createBook(db: pg.Pool, input: BookInput): Promise<BookSummary> {
  return inTransaction(db, async (c) => {
    const authorId = await resolveAuthor(c, input.author);
    const { rows } = await c.query(
      `INSERT INTO books (author_id, title, title_alt, read_period, read_precision, read_label)
       VALUES ($1, $2, $3, ${PERIOD}, $6, $7) RETURNING id`, bookParams(input, authorId));
    return bookById(c, rows[0].id);
  });
}

export async function updateBook(
  db: pg.Pool, id: number, input: BookInput,
): Promise<{ book: BookSummary; orphanedAuthor: Author | null }> {
  return inTransaction(db, async (c) => {
    const before = await c.query("SELECT author_id FROM books WHERE id = $1 FOR UPDATE", [id]);
    if (!before.rows[0]) throw new NotFound();
    const oldAuthorId: number = before.rows[0].author_id;
    const authorId = await resolveAuthor(c, input.author);
    await c.query(
      `UPDATE books SET author_id = $1, title = $2, title_alt = $3, read_period = ${PERIOD},
              read_precision = $6, read_label = $7
       WHERE id = $8`, [...bookParams(input, authorId), id]);
    const orphanedAuthor = oldAuthorId === authorId ? null : await bookless(c, oldAuthorId);
    return { book: await bookById(c, id), orphanedAuthor };
  });
}

export async function deleteBook(
  db: pg.Pool, id: number,
): Promise<{ deletedExcerpts: number; orphanedAuthor: Author | null }> {
  return inTransaction(db, async (c) => {
    const { rows } = await c.query("SELECT count(*)::int AS n FROM excerpts WHERE book_id = $1", [id]);
    const deleted = await c.query("DELETE FROM books WHERE id = $1 RETURNING author_id", [id]); // excerpts cascade
    if (!deleted.rows[0]) throw new NotFound();
    return { deletedExcerpts: rows[0].n, orphanedAuthor: await bookless(c, deleted.rows[0].author_id) };
  });
}

export async function updateAuthor(db: Db, id: number, a: { name: string; name_alt: string | null }): Promise<Author> {
  try {
    const { rows } = await db.query(
      "UPDATE authors SET name = $1, name_alt = $2 WHERE id = $3 RETURNING id, name, name_alt", [a.name, a.name_alt, id]);
    if (!rows[0]) throw new NotFound();
    return rows[0];
  } catch (err) {
    duplicateAuthor(err);
  }
}

export async function deleteAuthor(db: Db, id: number): Promise<void> {
  try {
    const { rowCount } = await db.query("DELETE FROM authors WHERE id = $1", [id]);
    if (!rowCount) throw new NotFound();
  } catch (err) {
    if ((err as { code?: string }).code === "23503") throw new Conflict("This author still has books");
    throw err;
  }
}

export async function createExcerpt(db: Db, bookId: number, e: ExcerptInput): Promise<Excerpt> {
  try {
    const { rows } = await db.query(
      `INSERT INTO excerpts (book_id, text, page, note) VALUES ($1, $2, $3, $4) RETURNING ${EXCERPT_COLS}`,
      [bookId, e.text, e.page, e.note]);
    return rows[0];
  } catch (err) {
    if ((err as { code?: string }).code === "23503") throw new NotFound();
    throw err;
  }
}

export async function updateExcerpt(db: Db, id: number, e: ExcerptInput): Promise<Excerpt> {
  const { rows } = await db.query(
    `UPDATE excerpts SET text = $1, page = $2, note = $3 WHERE id = $4 RETURNING ${EXCERPT_COLS}`,
    [e.text, e.page, e.note, id]);
  if (!rows[0]) throw new NotFound();
  return rows[0];
}

export async function deleteExcerpt(db: Db, id: number): Promise<void> {
  const { rowCount } = await db.query("DELETE FROM excerpts WHERE id = $1", [id]);
  if (!rowCount) throw new NotFound();
}
