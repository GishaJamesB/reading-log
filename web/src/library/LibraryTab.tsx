import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "../api.ts";
import type { Author, BookDetail, BookSummary, Excerpt } from "../../../src/shared/types.ts";
import { UiProvider, useConfirm, useToast } from "../ui/confirm.tsx";
import { AuthorForm } from "./AuthorForm.tsx";
import { BookList } from "./BookList.tsx";
import { BookPage } from "./BookPage.tsx";
import { ExcerptForm } from "./ExcerptForm.tsx";

const selectedFromHash = () => {
  const m = /^#library\/(\d+)$/.exec(location.hash);
  return m ? Number(m[1]) : null;
};
const select = (id: number | null) => { location.hash = id === null ? "#library" : `#library/${id}`; };

type Open =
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

  const loadDetail = useCallback(async (id: number | null) => {
    if (id === null) return setDetail(null);
    try {
      setDetail(await api.book(id));
    } catch (err) {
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

  async function deleteBook() {
    if (!detail) return;
    const n = detail.excerpts.length;
    const ok = await confirm(
      `Delete "${detail.book.title}" and its ${n} excerpt${n === 1 ? "" : "s"}? This can't be undone.`, "Delete book");
    if (!ok) return;
    try {
      await api.deleteBook(detail.book.id);
      select(null);
      await loadBooks();
    } catch (err) { await fail(err); }
  }

  async function deleteExcerpt(e: Excerpt) {
    if (!(await confirm("Delete this excerpt? This can't be undone.", "Delete excerpt"))) return;
    try {
      await api.deleteExcerpt(e.id);
      await refresh();
    } catch (err) { await fail(err); }
  }

  async function deleteAuthor(a: Author) {
    if (!(await confirm(`Delete ${a.name}?`, "Delete author"))) return;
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
      <BookList books={books} selectedId={selectedId} onSelect={select} />
      <section className="page">
        {books.length === 0 ? (
          <div className="welcome"><p>No books yet. Add your first book.</p></div>
        ) : !detail ? (
          <div className="welcome"><p>Choose a book on the left.</p></div>
        ) : (
          <BookPage
            detail={detail}
            onDelete={deleteBook}
            onAuthor={() => setOpen({ kind: "author", author: detail.book.author })}
            onAddExcerpt={() => setOpen({ kind: "excerpt", excerpt: null })}
            onEditExcerpt={(excerpt) => setOpen({ kind: "excerpt", excerpt })}
            onDeleteExcerpt={deleteExcerpt}
          />
        )}
      </section>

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

