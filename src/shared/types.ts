// Shapes shared by the Library API and the browser.
import type { Precision, ReadPeriodInput } from "./read-period.ts";

export interface Author { id: number; name: string; name_alt: string | null }
export interface AuthorWithCount extends Author { book_count: number }

export interface BookSummary {
  id: number;
  title: string;
  title_alt: string | null;
  author: Author;
  read_lower: string | null; // reading period is [read_lower, read_upper)
  read_upper: string | null;
  read_precision: Precision | null;
  read_label: string | null;
  excerpt_count: number;
}

export interface Excerpt { id: number; book_id: number; text: string; page: number | null; note: string | null }
export interface BookDetail { book: BookSummary; excerpts: Excerpt[] }

export interface BookInput {
  title: string;
  title_alt: string | null;
  author: { id: number } | { new: { name: string; name_alt: string | null } };
  period: ReadPeriodInput;
  read_label: string | null;
}

export interface ExcerptInput { text: string; page: number | null; note: string | null }

/** One MCP tool call the chat made while answering. */
export interface ToolCall { name: string; input: unknown; isError: boolean }
