import { useState } from "react";
import type { BookSummary } from "../../../src/shared/types.ts";
import { filterBooks } from "./filter.ts";
export { filterBooks };

export function BookList({ books, selectedId, onSelect, onAdd }: {
  books: BookSummary[]; selectedId: number | null; onSelect: (id: number) => void; onAdd?: () => void;
}) {
  const [query, setQuery] = useState("");
  const shown = filterBooks(books, query);
  return (
    <aside className="shelf">
      <div className="shelf-head">
        <input type="search" placeholder="Search title or author" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className="primary" onClick={onAdd} disabled={!onAdd}>+ Book</button>
      </div>
      {books.length > 0 && shown.length === 0 && <p className="shelf-empty">No book matches “{query.trim()}”.</p>}
      <ul className="shelf-list">
        {shown.map((b) => (
          <li key={b.id}>
            <button type="button" className={b.id === selectedId ? "on" : ""} onClick={() => onSelect(b.id)}>
              <span className="t">{b.title}</span>
              <span className="s">{b.author.name}{b.read_label ? ` · ${b.read_label}` : ""}</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
