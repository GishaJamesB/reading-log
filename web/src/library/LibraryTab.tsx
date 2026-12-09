import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api.ts";
import type { Author, BookDetail, BookInput, BookSummary, Excerpt } from "../../../src/shared/types.ts";
import { UiProvider, useConfirm, useToast } from "../ui/confirm.tsx";
import { latestOnly } from "../ui/helpers.ts";
import { AuthorForm } from "./AuthorForm.tsx";
import { BookForm } from "./BookForm.tsx";
import { BookList } from "./BookList.tsx";
import { BookPage } from "./BookPage.tsx";
import { ExcerptForm } from "./ExcerptForm.tsx";

const selectedFromHash = () => {
  const m = /^#library\/(\d+)$/.exec(location.hash);
  return m ? Number(m[1]) : null;
};
const select = (id: number | null) => { location.hash = id === null ? "#library" : `#library/${id}`; };

type Open =
  | { kind: "book"; book: BookSummary | null }
  | { kind: "excerpt"; excerpt: Excerpt | null }
  | { kind: "author"; author: Author }
  | null;

export function LibraryTab() {
  return <UiProvider><Library /></UiProvider>;
}

function Library() {
  const confirm = useConfirm();
  const toast = useToast();
  const [books, setBooks] = useState<BookSummary[] | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(selectedFromHash);
  const [detail, setDetail] = useState<BookDetail | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => { if (location.hash.startsWith("#library")) setSelectedId(selectedFromHash()); };
    addEventListener("hashchange", onHash);
    return () => removeEventListener("hashchange", onHash);
  }, []);

  const loadBooks = useCallback(async () => {
    try {
      setBooks(await api.books());
      setLoadError(null);
    } catch (err) {
      setLoadError((err as Error).message);
    }
  }, []);

  // Quick clicks: only the answer for the book selected last may be shown.
  const latest = useRef(latestOnly());
  const loadDetail = useCallback(async (id: number | null) => {
    const token = latest.current.start();
    if (id === null) return setDetail(null);
    try {
      const d = await api.book(id);
      if (latest.current.isCurrent(token)) setDetail(d);
    } catch (err) {
      if (!latest.current.isCurrent(token)) return;
      setDetail(null);
      if (err instanceof ApiError && err.status === 404) select(null);
      else toast((err as Error).message);
    }
  }, [toast]);

  useEffect(() => { void loadBooks(); }, [loadBooks]);
  useEffect(() => { void loadDetail(selectedId); }, [selectedId, loadDetail]);

  const refresh = useCallback(async () => {
    await Promise.all([loadBooks(), loadDetail(selectedFromHash())]);
  }, [loadBooks, loadDetail]);

  /** For actions outside a form: a 404 means someone (another tab) removed it. */
  const fail = useCallback(async (err: unknown) => {
    if (err instanceof ApiError && err.status === 404) {
      toast("This item no longer exists");
      setOpen(null);
      await refresh();
    } else {
      toast((err as Error).message);
    }
  }, [toast, refresh]);

  /** Form saves: a 404 closes the form and refreshes; other errors stay in the form. */
  const save = (action: () => Promise<unknown>) => async () => {
    try {
      await action();
      setOpen(null);
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return fail(err);
      throw err;
    }
  };

  async function saveBook(book: BookSummary | null, input: BookInput) {
    try {
      if (!book) {
        const created = await api.createBook(input);
        setOpen(null);
        await loadBooks();
        select(created.id);
        return;
      }
      const { orphanedAuthor } = await api.updateBook(book.id, input);
      setOpen(null);
      await refresh();
      if (orphanedAuthor) await deleteAuthor(orphanedAuthor, `${orphanedAuthor.name} has no books left. Delete this author?`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404 && err.field === undefined) return fail(err);
      throw err;
    }
  }

  async function deleteBook() {
    if (!detail) return;
    const n = detail.excerpts.length;
    const ok = await confirm(
      `Delete "${detail.book.title}" and its ${n} excerpt${n === 1 ? "" : "s"}? This can't be undone.`, "Delete book");
    if (!ok) return;
    try {
      const { orphanedAuthor } = await api.deleteBook(detail.book.id);
      select(null);
      await loadBooks();
      if (orphanedAuthor) await deleteAuthor(orphanedAuthor, `${orphanedAuthor.name} has no books left. Delete this author?`);
    } catch (err) { await fail(err); }
  }

  async function deleteExcerpt(e: Excerpt) {
    if (!(await confirm("Delete this excerpt? This can't be undone.", "Delete excerpt"))) return;
    try {
      await api.deleteExcerpt(e.id);
      await refresh();
    } catch (err) { await fail(err); }
  }

  async function deleteAuthor(a: Author, question = `Delete ${a.name}?`) {
    if (!(await confirm(question, "Delete author"))) return;
    try {
      await api.deleteAuthor(a.id);
      setOpen(null);
      await refresh();
    } catch (err) { await fail(err); }
  }

  if (loadError && !books) return <div className="library"><p className="pad field-error">Couldn't load the library: {loadError}</p></div>;
  if (!books) return <div className="library"><p className="pad muted">Loading…</p></div>;

  return (
    <div className="library">
      <BookList books={books} selectedId={selectedId} onSelect={select} onAdd={() => setOpen({ kind: "book", book: null })} />
      <section className="page">
        {books.length === 0 ? (
          <div className="welcome">
            <p>No books yet. Add your first book.</p>
            <button type="button" className="primary" onClick={() => setOpen({ kind: "book", book: null })}>+ Book</button>
          </div>
        ) : !detail ? (
          <div className="welcome"><p>Choose a book on the left.</p></div>
        ) : (
          <BookPage
            detail={detail}
            onEdit={() => setOpen({ kind: "book", book: detail.book })}
            onDelete={deleteBook}
            onAuthor={() => setOpen({ kind: "author", author: detail.book.author })}
            onAddExcerpt={() => setOpen({ kind: "excerpt", excerpt: null })}
            onEditExcerpt={(excerpt) => setOpen({ kind: "excerpt", excerpt })}
            onDeleteExcerpt={deleteExcerpt}
          />
        )}
      </section>

      {open?.kind === "book" && (
        <BookForm book={open.book} onClose={() => setOpen(null)} onSave={(input) => saveBook(open.book, input)} />
      )}
      {open?.kind === "excerpt" && detail && (
        <ExcerptForm
          excerpt={open.excerpt}
          onClose={() => setOpen(null)}
          onSave={(input) => save(() => open.excerpt
            ? api.updateExcerpt(open.excerpt.id, input)
            : api.createExcerpt(detail.book.id, input))()}
        />
      )}
      {open?.kind === "author" && (
        <AuthorForm
          author={open.author} books={books}
          onClose={() => setOpen(null)}
          onSave={(a) => save(() => api.updateAuthor(open.author.id, a))()}
          onDelete={() => deleteAuthor(open.author)}
        />
      )}
    </div>
  );
}

