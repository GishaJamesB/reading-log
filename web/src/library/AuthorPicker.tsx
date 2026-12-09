import { useEffect, useState } from "react";
import { api } from "../api.ts";
import type { AuthorWithCount } from "../../../src/shared/types.ts";
import type { BookFormState } from "./book-form-state.ts";
import { filterAuthors } from "./filter.ts";

type Value = BookFormState["author"];

/** Type to find an author in either script, or add a new one. */
export function AuthorPicker({ value, error, onChange }: { value: Value; error?: string; onChange: (v: Value) => void }) {
  const [authors, setAuthors] = useState<AuthorWithCount[]>([]);
  const [query, setQuery] = useState("");
  useEffect(() => { api.authors().then(setAuthors, () => setAuthors([])); }, []);

  const errorLine = error && <div className="field-error">{error}</div>;

  if (value && "id" in value) {
    return (
      <div className="field picker">
        <span className="field-label">Author</span>
        <div className="chosen">
          <span>{value.label}</span>
          <button type="button" className="link small" onClick={() => onChange(null)}>Change</button>
        </div>
        {errorLine}
      </div>
    );
  }

  if (value && "new" in value) {
    const set = (patch: Partial<{ name: string; name_alt: string }>) => onChange({ new: { ...value.new, ...patch } });
    return (
      <div className="field picker">
        <span className="field-label">Author</span>
        <div className="new-author">
          <label className="field"><span>New author's name (Malayalam)</span>
            <input type="text" value={value.new.name} autoFocus onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="field" style={{ marginBottom: 6 }}><span>Name (English / transliterated)</span>
            <input type="text" value={value.new.name_alt} onChange={(e) => set({ name_alt: e.target.value })} /></label>
          <button type="button" className="link small" onClick={() => onChange(null)}>Choose an existing author instead</button>
        </div>
        {errorLine}
      </div>
    );
  }

  const matches = filterAuthors(authors, query);
  return (
    <div className="field picker">
      <span className="field-label">Author</span>
      <input type="search" placeholder="Type to find an author" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul>
        {matches.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => onChange({ id: a.id, label: a.name })}>
              {a.name}{a.name_alt ? <span className="muted"> · {a.name_alt}</span> : null}
            </button>
          </li>
        ))}
        <li>
          <button type="button" onClick={() => onChange({ new: { name: query.trim(), name_alt: "" } })}>
            + New author{query.trim() ? ` "${query.trim()}"` : ""}
          </button>
        </li>
      </ul>
      {errorLine}
    </div>
  );
}
