import { useEffect, useState, type FormEvent } from "react";
import { api, ApiError } from "../api.ts";
import type { AuthorWithCount, BookInput, BookSummary } from "../../../src/shared/types.ts";
import { Dialog } from "../ui/Dialog.tsx";
import { useConfirm } from "../ui/confirm.tsx";
import { AuthorPicker } from "./AuthorPicker.tsx";
import { initialState, toInput, withPeriod } from "./book-form-state.ts";
import { ReadPeriodField } from "./ReadPeriodField.tsx";

/** Add (book null) or edit a book. onSave throws ApiError to show a message under a field. */
export function BookForm({ book, onSave, onClose }: {
  book: BookSummary | null; onSave: (input: BookInput) => Promise<void>; onClose: () => void;
}) {
  const [start] = useState(() => initialState(book));
  const [s, setS] = useState(start);
  const confirm = useConfirm();
  const dirty = JSON.stringify(s) !== JSON.stringify(start);
  const dismiss = async () => { if (!dirty || await confirm("Discard your changes?", "Discard")) onClose(); };
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [authors, setAuthors] = useState<AuthorWithCount[]>([]);
  useEffect(() => { api.authors().then(setAuthors, () => setAuthors([])); }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const input = toInput(s, authors);
    if ("error" in input) return setError({ field: input.field, message: input.error });
    setSaving(true);
    setError(null);
    try {
      await onSave(input);
    } catch (err) {
      setError({ field: (err as ApiError).field, message: (err as Error).message });
      setSaving(false);
    }
  }

  const errorFor = (f: string) => (error?.field === f ? error.message : undefined);
  const known = ["title", "author", "period"];
  return (
    <Dialog title={book ? "Edit book" : "Add book"} onClose={onClose} onDismiss={dismiss}>
      <form onSubmit={submit}>
        <label className="field"><span>Title (Malayalam, optional)</span>
          <input type="text" value={s.title} autoFocus onChange={(e) => setS({ ...s, title: e.target.value })} />
          {errorFor("title") && <div className="field-error">{errorFor("title")}</div>}
        </label>
        <label className="field"><span>Title (English / transliterated)</span>
          <input type="text" value={s.title_alt} onChange={(e) => setS({ ...s, title_alt: e.target.value })} />
        </label>
        <AuthorPicker
          value={s.author} authors={authors} query={s.authorQuery} error={errorFor("author")}
          onChange={(author) => setS({ ...s, author })} onQuery={(authorQuery) => setS({ ...s, authorQuery })}
        />
        <ReadPeriodField
          period={s.period} label={s.label} labelDefault={s.labelDefault} oneDayShort={s.oneDayShort}
          error={errorFor("period")}
          onPeriod={(p) => setS(withPeriod(s, p))}
          onLabel={(label) => setS({ ...s, label })}
        />
        {error && !known.includes(error.field ?? "") && <div className="field-error">{error.message}</div>}
        <div className="actions">
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Dialog>
  );
}
