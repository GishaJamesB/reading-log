# Library UI: add, edit and delete authors, books and excerpts

Date: 2026-12-08
Status: approved 2026-12-09

## Why

The reading log is filled today by hand-written `INSERT` statements in psql.
The owner wants a pleasant local screen to add, correct and remove authors,
books and excerpts, and to have it live in the same app as the Gemini chat.
Hand-entered SQL has already produced a wrong value: a book labelled
"Sept 2026" is stored as `[2026-09-01,2026-09-30)`, which ends on the 29th
because the range end is exclusive. The form must make that kind of mistake
impossible.

This is a personal learning project. It runs only on the owner's Mac; it will
not be hosted.

## Goals

- Add, edit and delete authors, books and excerpts from a browser.
- Enter "when I read it" the way a person thinks about it, and store the exact
  range the database expects.
- One app, one command: a **Library** tab and the existing **Chat** tab.
- A good-looking, calm interface that renders Malayalam well.

## Non-goals

- Hosting, deployment, login or multiple users.
- Bulk import, export or undo history.
- Changing the database schema.
- Changing the MCP server or its tools (they stay read-only).

## Anti-goals (would count as failure even if it works)

- The MCP server or the chat ever gaining write access to the database.
- Silent data loss: a delete that removes more than the user was told about.
- Books left without an author.
- A `read_period` that does not cover the period its label names.

## Constraints

- TypeScript throughout, in the existing repo, alongside the MCP server and
  chat code. Node 24.
- PostgreSQL 18 schema as in `schema.sql`; insert/update triggers normalise
  Malayalam text (`ml_normalize`). Relevant columns:
  - `authors(id, name NOT NULL UNIQUE, name_alt)`
  - `books(id, author_id NOT NULL → authors, title NOT NULL, title_alt,
    read_period daterange, read_precision in (day|month|year|period),
    read_label)`
  - `excerpts(id, book_id NOT NULL → books ON DELETE CASCADE, text NOT NULL,
    page, note)`
  - `authors` has no cascade: the database refuses to delete an author who
    still has books.
- Connection settings come from the project's `.env`: `DATABASE_URL` (writing role, Library only) and `MCP_DATABASE_URL` (read-only role, MCP server and chat).
- The server listens on 127.0.0.1 only.
- Tests run against the fixture database built from `test/fixture.sql`, never
  the real data.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | One React app (Vite) with Library and Chat tabs, served by one TypeScript backend (Hono) that also handles chat and the edit API. | Rebuilding the chat page in React is extra work now; in return one app, one look, one command. |
| B | A separate admin app with its own API server next to the existing chat app. | Quickest to start; two servers to run and two looks that drift. |
| C | Server-rendered pages (Hono + HTML, a little JS), no React. | Least code; not React, which the owner asked for, and harder to grow. |

The owner picked A. Python was considered for the backend and set aside:
React is TypeScript anyway, and the backend can reuse the existing `pg`, `zod`
and test setup and share types with the frontend.

## What the owner decided

### Layout: book list + book page

```
┌ Reading log ─────────────── Library | Chat ┐
│ [🔍 Search books]  [+ Book] │ Title (ml)           [Edit] [Delete]
│ ▸ Book A   Author · Sept 26 │ Title (en) · Author · read Sept 2026
│   Book B   Author · 2025    │ Excerpts (3)              [+ Excerpt]
│   Book C   Author · Mar 26  │ │ excerpt text…   p. 12  [Edit][Delete]
│                             │ │ excerpt text…   p. 30  [Edit][Delete]
└─────────────────────────────┴───────────────────────────────────┘
```

- Left: all books, newest read first, with a search box that filters by title
  or author in either script.
- Right: the selected book's details and its excerpts, with Edit and Delete
  for the book and for each excerpt.

### Book form

- Title (Malayalam) — required. Title (English / transliterated) — optional.
- Author: a type-to-search box over existing authors (either name), with a
  "+ New author" entry that creates one from the form (Malayalam name required,
  English name optional).
- **When did you read it?** First pick the kind of date, then the matching
  inputs appear:

  | Choice | Inputs | Stored `read_period` | `read_precision` | Default label |
  |---|---|---|---|---|
  | Day | one date | `[d, d+1)` | `day` | `12 Mar 2026` |
  | Month | month + year | `[first of month, first of next month)` | `month` | `Sept 2026` |
  | Year | year | `[Jan 1, Jan 1 next year)` | `year` | `2026` |
  | Range | from date, to date (inclusive) | `[from, to+1)` | `period` | `Jan–Mar 2026` or `1 Jun – 15 Jul 2026` |
  | Not set | none | `NULL` | `NULL` | `NULL` |

  Under the inputs the form shows what will be saved ("Saved as 1–30 Sept
  2026 · label Sept 2026") and the label can be edited before saving.

## Proposals the owner reviewed without changing

- **Excerpts:** "+ Excerpt" on the book page opens a form with a large text
  box (required), optional page number and optional note. Each excerpt has
  Edit and Delete.
- **Authors:** clicking the author's name on a book page opens a small form to
  correct the names, listing that author's books.
- **Deleting:** every delete asks for confirmation. Deleting a book also
  deletes its excerpts and the confirmation says how many. An author can be
  deleted only when they have no books; otherwise the button explains why not.
- **Look:** the warm style of the current chat page — cream background,
  terracotta accent, Malayalam-friendly fonts — following the system's light or
  dark setting.
- **Safety:** edits go through a separate, writable database pool used only by
  the edit API; the MCP server keeps its read-only connection, so the chat
  still cannot change data. Every write is validated on the server (zod) before
  it reaches the database.
- **Existing data:** saving a book through the form always recomputes its
  range from the chosen inputs.

## Owner's decision after the builder review

- **Separate read-only database role for the chat and MCP server.** A
  `reading_log_reader` role with `CONNECT` and `SELECT` only (plus `USAGE` on
  the schema and `EXECUTE` on the search functions) is created by a setup
  script. The MCP server and chat connect as it through a new
  `MCP_DATABASE_URL` in `.env`; the session-level read-only option stays as a
  second layer. Only the Library's edit API uses `DATABASE_URL` with the
  writing role. When the app starts the MCP server as a child process it
  passes only `MCP_DATABASE_URL`, never the writing URL. The test setup creates
  the same role in the test database, and a test checks that a write through
  the MCP connection is refused by the role itself (with the session option
  off).

## Calls made after the builder review (marked as Claude's, for the owner to check)

- **Loading an existing book into the form** (Claude's call). The form picks
  the date kind from the stored range: an exact day, calendar month or
  calendar year opens as Day, Month or Year; anything else opens as Range with
  its real dates. One exception catches the known mistake: a range that is
  exactly one day short of a calendar month or year (e.g. `[2026-09-01,
  2026-09-30)`) opens as that Month or Year with a note: "The saved dates end
  one day early; saving will store the whole month." So the September book is
  fixed when the owner opens it and presses Save, and nothing changes in the
  database until then.
- **Labels** (Claude's call). The range is always computed from the date
  inputs, never from the label, which is what meets the "range covers its
  period" anti-goal; the label is free text and is not parsed. The label
  follows the default for the chosen dates until the owner types in it; after
  that it stays as typed, with a small "reset to default" link.
- **New authors and books without authors** (Claude's call). A "+ New author"
  from the book form is created in the same database transaction as the book,
  so an abandoned or failed save leaves no stray author. When editing a book
  moves it to another author and the old author is left with no books, the app
  asks whether to delete the old author. With both rules no author can end up
  with no books through the UI, so no separate Authors screen is needed.

## Shape of the build

- **Frontend** (`web/`, Vite + React + TypeScript): Library and Chat tabs. The
  chat tab keeps today's behaviour (example questions, answers, the
  "Looked up N times" details). Plain CSS (no UI framework) to keep the look
  under the owner's control.
- **Backend** (`src/app/`, Hono on Node):
  - `GET/POST/PATCH/DELETE` JSON endpoints for authors, books and excerpts
    under `/api/…`.
  - `POST /api/chat`, reusing `src/chat/gemini.ts` and `src/chat/mcp.ts`.
  - Serves the built frontend in production mode; in development Vite proxies
    `/api` to the backend.
- **Database access:** a new write module next to `src/queries.ts`, using its
  own pool without `default_transaction_read_only`. The date-range rules live
  in one shared function used by both the form (preview) and the server
  (what is saved), so they cannot disagree.
- **Commands:** `npm run app` builds and starts everything; `npm run dev` runs
  Vite and the backend with reload. The old `npm run chat` and `public/` are
  replaced by the new app.
- **Tests:** server-side tests for every endpoint against the fixture
  database (each test run rebuilds it), unit tests for the date-range function
  covering month lengths, leap years and the Range end date. The fixture may
  gain a second author and book to test delete rules.

## Left to the builder

- Component structure, state management and data fetching in React.
- Exact API paths and payload shapes, as long as they validate on the server.
- Exact colours, spacing and typography within the described style.
- How search on the book list is implemented (client-side filter is fine at
  this data size).
