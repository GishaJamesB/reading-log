// Talks to the app's JSON API. Errors come back as ApiError with the status
// and, for a form problem, the field to show the message under.
import type {
  Author, AuthorWithCount, BookDetail, BookInput, BookSummary, Excerpt, ExcerptInput, ToolCall,
} from "../../src/shared/types.ts";

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly field?: string) { super(message); }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach the app. Is it still running?", 0);
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) throw new ApiError(data?.error ?? res.statusText, res.status, data?.field ?? undefined);
  return data as T;
}

export const api = {
  books: () => request<BookSummary[]>("GET", "/api/books"),
  book: (id: number) => request<BookDetail>("GET", `/api/books/${id}`),
  createBook: (b: BookInput) => request<BookSummary>("POST", "/api/books", b),
  updateBook: (id: number, b: BookInput) =>
    request<{ book: BookSummary; orphanedAuthor: Author | null }>("PUT", `/api/books/${id}`, b),
  deleteBook: (id: number) => request<{ deletedExcerpts: number; orphanedAuthor: Author | null }>("DELETE", `/api/books/${id}`),
  authors: () => request<AuthorWithCount[]>("GET", "/api/authors"),
  updateAuthor: (id: number, a: { name: string; name_alt: string | null }) =>
    request<Author>("PUT", `/api/authors/${id}`, a),
  deleteAuthor: (id: number) => request<void>("DELETE", `/api/authors/${id}`),
  createExcerpt: (bookId: number, e: ExcerptInput) => request<Excerpt>("POST", `/api/books/${bookId}/excerpts`, e),
  updateExcerpt: (id: number, e: ExcerptInput) => request<Excerpt>("PUT", `/api/excerpts/${id}`, e),
  deleteExcerpt: (id: number) => request<void>("DELETE", `/api/excerpts/${id}`),
  chat: (conversationId: string | null, message: string) =>
    request<{ conversationId: string; reply: string; toolCalls: ToolCall[] }>("POST", "/api/chat", { conversationId, message }),
};
