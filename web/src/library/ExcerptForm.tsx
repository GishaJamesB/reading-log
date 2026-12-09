import { useState, type FormEvent } from "react";
import { ApiError } from "../api.ts";
import type { Excerpt, ExcerptInput } from "../../../src/shared/types.ts";
import { Dialog } from "../ui/Dialog.tsx";
import { useConfirm } from "../ui/confirm.tsx";

/** Add (excerpt null) or edit an excerpt. onSave throws ApiError to show a message. */
export function ExcerptForm({ excerpt, onSave, onClose }: {
  excerpt: Excerpt | null; onSave: (e: ExcerptInput) => Promise<void>; onClose: () => void;
}) {
  const [text, setText] = useState(excerpt?.text ?? "");
  const [page, setPage] = useState(excerpt?.page?.toString() ?? "");
  const [note, setNote] = useState(excerpt?.note ?? "");
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const confirm = useConfirm();
  const dirty = text !== (excerpt?.text ?? "") || page !== (excerpt?.page?.toString() ?? "") || note !== (excerpt?.note ?? "");
  const dismiss = async () => { if (!dirty || await confirm("Discard your changes?", "Discard")) onClose(); };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return setError({ field: "text", message: "Text is required" });
    const p = page.trim() === "" ? null : Number(page);
    if (p !== null && (!Number.isInteger(p) || p < 1)) return setError({ field: "page", message: "Page must be a whole number, 1 or more" });
    setSaving(true);
    try {
      await onSave({ text, page: p, note: note.trim() || null });
    } catch (err) {
      setError({ field: (err as ApiError).field, message: (err as Error).message });
      setSaving(false);
    }
  }

  const fieldError = (f: string) => error?.field === f && <div className="field-error">{error.message}</div>;
  return (
    <Dialog title={excerpt ? "Edit excerpt" : "Add excerpt"} onClose={onClose} onDismiss={dismiss}>
      <form onSubmit={submit}>
        <label className="field"><span>Text</span>
          <textarea rows={8} value={text} autoFocus onChange={(e) => setText(e.target.value)} />
          {fieldError("text")}
        </label>
        <div className="row">
          <label className="field"><span>Page</span>
            <input type="number" min={1} value={page} onChange={(e) => setPage(e.target.value)} />
            {fieldError("page")}
          </label>
          <label className="field" style={{ flex: 3 }}><span>Note</span>
            <input type="text" value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>
        {error && !["text", "page"].includes(error.field ?? "") && <div className="field-error">{error.message}</div>}
        <div className="actions">
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={saving}>{saving ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Dialog>
  );
}
