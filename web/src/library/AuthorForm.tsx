import { useState, type FormEvent } from "react";
import { ApiError } from "../api.ts";
import type { Author, BookSummary } from "../../../src/shared/types.ts";
import { Dialog } from "../ui/Dialog.tsx";
import { useConfirm } from "../ui/confirm.tsx";
import { fromBoxes, toBoxes } from "./book-form-state.ts";

/** Edit an author's names; lists their books; offers delete only when they have none. */
export function AuthorForm({ author, books, onSave, onDelete, onClose }: {
  author: Author; books: BookSummary[];
  onSave: (a: { name: string; name_alt: string | null }) => Promise<void>;
  onDelete: () => Promise<void>; onClose: () => void;
}) {
  const [start] = useState(() => toBoxes(author.name, author.name_alt));
  const [name, setName] = useState(start.native);
  const [nameAlt, setNameAlt] = useState(start.alt);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const theirs = books.filter((b) => b.author.id === author.id);
  const confirm = useConfirm();
  const dirty = name !== start.native || nameAlt !== start.alt;
  const dismiss = async () => { if (!dirty || await confirm("Discard your changes?", "Discard")) onClose(); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const names = fromBoxes(name, nameAlt);
    if (!names) return setError("Enter a name");
    setSaving(true);
    try {
      await onSave({ name: names.name, name_alt: names.alt });
    } catch (err) {
      setError((err as ApiError).message);
      setSaving(false);
    }
  }

  return (
    <Dialog title="Author" onClose={onClose} onDismiss={dismiss}>
      <form onSubmit={submit}>
        <label className="field"><span>Name (Malayalam, optional)</span>
          <input type="text" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
          {error && <div className="field-error">{error}</div>}
        </label>
        <label className="field"><span>Name (English / transliterated)</span>
          <input type="text" value={nameAlt} onChange={(e) => setNameAlt(e.target.value)} />
        </label>
        <div className="field-label">Books</div>
        {theirs.length
          ? <ul style={{ margin: "0 0 8px", paddingLeft: 20 }}>{theirs.map((b) => <li key={b.id}>{b.title}</li>)}</ul>
          : <p className="muted small">No books.</p>}
        <div className="actions">
          {theirs.length === 0 && (
            <button type="button" className="ghost-danger" style={{ marginRight: "auto" }} onClick={onDelete}>Delete author</button>
          )}
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Dialog>
  );
}
