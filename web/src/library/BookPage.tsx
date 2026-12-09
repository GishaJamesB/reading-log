import type { BookDetail, Excerpt } from "../../../src/shared/types.ts";

/** One book: its details, then its excerpts. All changes go through the callbacks. */
export function BookPage({ detail, onEdit, onDelete, onAuthor, onAddExcerpt, onEditExcerpt, onDeleteExcerpt }: {
  detail: BookDetail;
  onEdit?: () => void;
  onDelete: () => void;
  onAuthor: () => void;
  onAddExcerpt: () => void;
  onEditExcerpt: (e: Excerpt) => void;
  onDeleteExcerpt: (e: Excerpt) => void;
}) {
  const { book, excerpts } = detail;
  return (
    <div className="page-inner">
      <h2>{book.title}</h2>
      {book.title_alt && <div className="alt">{book.title_alt}</div>}
      <div className="byline">
        <button type="button" className="link" onClick={onAuthor} title="Edit author">
          {book.author.name}{book.author.name_alt ? ` (${book.author.name_alt})` : ""}
        </button>
        <span className="muted">{book.read_label ? `read ${book.read_label}` : "reading date not set"}</span>
      </div>
      <div className="page-actions">
        <button type="button" className="secondary" onClick={onEdit} disabled={!onEdit}>Edit</button>
        <button type="button" className="ghost-danger" onClick={onDelete}>Delete</button>
      </div>

      <div className="section-head">
        <h3>Excerpts ({excerpts.length})</h3>
        <button type="button" className="secondary" onClick={onAddExcerpt}>+ Excerpt</button>
      </div>
      {excerpts.length === 0 && <p className="muted">No excerpts yet.</p>}
      {excerpts.map((e) => (
        <article key={e.id} className="excerpt">
          <div className="text">{e.text}</div>
          <div className="meta">
            {e.page !== null && <span>p. {e.page}</span>}
            <span className="grow">{e.note}</span>
            <button type="button" className="link small" onClick={() => onEditExcerpt(e)}>Edit</button>
            <button type="button" className="ghost-danger small" onClick={() => onDeleteExcerpt(e)}>Delete</button>
          </div>
        </article>
      ))}
    </div>
  );
}
