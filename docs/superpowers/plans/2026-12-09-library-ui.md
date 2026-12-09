# Library UI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One local app with a Library tab (add, edit, delete authors, books, excerpts) and the existing Gemini Chat tab, with the chat on a read-only database role.

**Architecture:** A Hono backend (`src/app/`) serves a JSON API and the built React frontend (`web/`, Vite). Writes go through `src/library.ts` on a writable pool (`DATABASE_URL`); the MCP server and chat use a separate read-only role (`MCP_DATABASE_URL`). Date-range rules live once in `src/shared/read-period.ts`, imported by both sides.

**Tech Stack:** Node 24, TypeScript 5.9, Hono 5 + @hono/node-server 2, React 19, Vite 8, pg, zod 4, node:test + tsx, PostgreSQL 18.

**Spec:** `docs/superpowers/specs/2026-12-08-library-ui-design.md`

## Global Constraints

- Work only inside `/Users/gishajames/reading-log`. No reads or writes outside it.
- Commit messages: plain imperative subject, no `Co-Authored-By` or any Claude attribution line.
- Server listens on `127.0.0.1` only. Default port `3030` (env `APP_PORT`).
- `DATABASE_URL` = writing role, used only by the Library API. `MCP_DATABASE_URL` = read-only role `reading_log_reader`, used by the MCP server and chat. The MCP child process must never receive `DATABASE_URL`.
- Keep `default_transaction_read_only=on` on the read-only pool as a second layer.
- Tests never touch the real data: they run against `reading_log_test`, rebuilt from `schema.sql` + `test/fixture.sql` by `npm test`'s `pretest`.
- No changes to `schema.sql` or to the MCP tools.
- Month abbreviations in labels: `Jan Feb Mar Apr May Jun Jul Aug Sept Oct Nov Dec` (note `Sept`).
- Look: cream background, terracotta accent (`#9a4f2c` light / `#e0956b` dark), Malayalam-friendly font stack `"Noto Sans Malayalam", "Manjari", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`, follows `prefers-color-scheme`. Plain CSS, no UI framework.

## Review Focus

1. Malayalam typed with old-style chillu (e.g. `ന്‍`) for an author name that already exists in new form: the database normalises it, so the unique constraint fires; expect a 409 "An author with this name already exists", never a 500. → Task 3.
2. Whitespace-only or empty title, author name or excerpt text: rejected with 400 and a field message; leading/trailing spaces trimmed on save. → Task 4.
3. Impossible or backwards dates: `2026-02-30`, a Range whose `to` is before `from`, month `13`: rejected with 400; Feb in a leap year (`2028`) ends on the 29th. → Tasks 1 and 4.
4. Acting on something already deleted (stale tab, double click): `PATCH`/`DELETE` on a missing id returns 404 and the UI shows "This item no longer exists" and refreshes the list. → Tasks 4 and 6.
5. A long, multi-paragraph excerpt (≈ 8,000 characters with blank lines): saved and shown back with newlines intact; request body limit 1 MB. → Tasks 4 and 6.

---

### Task 1: Read-period rules (shared)

**Files:**
- Create: `src/shared/read-period.ts`
- Test: `test/read-period.test.ts`

**Interfaces:**
- Produces (all dates are `YYYY-MM-DD` strings, ranges are `[lower, upperExclusive)`):
  ```ts
  export type Precision = "day" | "month" | "year" | "period";
  export type ReadPeriodInput =
    | { kind: "none" }
    | { kind: "day"; date: string }
    | { kind: "month"; year: number; month: number }   // month 1–12
    | { kind: "year"; year: number }
    | { kind: "range"; from: string; to: string };     // to is inclusive
  export interface StoredPeriod { lower: string | null; upperExclusive: string | null; precision: Precision | null }
  export function validatePeriod(input: ReadPeriodInput): string | null;          // error message or null
  export function toStored(input: ReadPeriodInput): StoredPeriod;                  // assumes valid input
  export function defaultLabel(input: ReadPeriodInput): string | null;
  export function describePeriod(input: ReadPeriodInput): string | null;           // "1–30 Sept 2026"
  export function fromStored(lower: string | null, upperExclusive: string | null):
    { input: ReadPeriodInput; oneDayShort: boolean };
  export function nextLabel(current: string, previousDefault: string, newDefault: string): string;
  ```

- [ ] **Step 1: Write the failing tests** in `test/read-period.test.ts` (no database import):
  - `toStored({kind:"day",date:"2026-03-12"})` → `{lower:"2026-03-12",upperExclusive:"2026-03-13",precision:"day"}`
  - `toStored({kind:"month",year:2026,month:9})` → `{lower:"2026-09-01",upperExclusive:"2026-10-01",precision:"month"}`
  - `toStored({kind:"month",year:2026,month:12})` → upperExclusive `"2027-01-01"`
  - `toStored({kind:"year",year:2026})` → `["2026-01-01","2027-01-01"]`, `"year"`
  - `toStored({kind:"range",from:"2026-06-01",to:"2026-07-15"})` → `["2026-06-01","2026-07-16"]`, `"period"`
  - `toStored({kind:"none"})` → all three `null`
  - `defaultLabel`: day `"12 Mar 2026"`; month 9/2026 `"Sept 2026"`; year `"2026"`; range Jan 1–Mar 31 2026 `"Jan–Mar 2026"`; range 2025-11-01–2026-02-28 `"Nov 2025–Feb 2026"`; range 2026-06-01–2026-07-15 `"1 Jun – 15 Jul 2026"`; range 2025-12-20–2026-01-05 `"20 Dec 2025 – 5 Jan 2026"`; none `null`
  - `describePeriod`: month 9/2026 `"1–30 Sept 2026"`; month 2/2028 `"1–29 Feb 2028"`; day `"12 Mar 2026"`; year `"1 Jan – 31 Dec 2026"`; range 2026-06-01–2026-07-15 `"1 Jun – 15 Jul 2026"`
  - `validatePeriod`: `{kind:"day",date:"2026-02-30"}` → non-null; `{kind:"month",year:2026,month:13}` → non-null; `{kind:"range",from:"2026-07-15",to:"2026-06-01"}` → `"The end date is before the start date"`; year `1899` → non-null (allowed 1900–2100); valid inputs → `null`
  - `fromStored("2026-09-01","2026-10-01")` → `{input:{kind:"month",year:2026,month:9},oneDayShort:false}`
  - `fromStored("2026-09-01","2026-09-30")` → `{input:{kind:"month",year:2026,month:9},oneDayShort:true}`
  - `fromStored("2026-01-01","2026-12-31")` → year 2026, `oneDayShort:true`
  - `fromStored("2026-03-12","2026-03-13")` → day; `fromStored("2026-01-01","2027-01-01")` → year
  - `fromStored("2026-06-01","2026-07-16")` → `{kind:"range",from:"2026-06-01",to:"2026-07-15"}`, `oneDayShort:false`
  - `fromStored(null,null)` → `{kind:"none"}`
  - `nextLabel("Sept 2026","Sept 2026","Oct 2026")` → `"Oct 2026"`; `nextLabel("My label","Sept 2026","Oct 2026")` → `"My label"`

- [ ] **Step 2: Run to see them fail**
  Run: `node --import tsx --test test/read-period.test.ts`
  Expected: FAIL, cannot find module `src/shared/read-period.ts`.

- [ ] **Step 3: Implement `src/shared/read-period.ts`**
  Pure functions, no imports. Do date math on UTC `Date` built from the string parts (never local time); a date string is valid only if it round-trips through the UTC date unchanged. `fromStored` checks, in order: day, calendar month, calendar year, then "one day short" of a calendar month or year (upper is the last day of that month/year), else range with `to = upperExclusive − 1 day`.

- [ ] **Step 4: Run to see them pass**
  Run: `node --import tsx --test test/read-period.test.ts`
  Expected: PASS, all tests.

- [ ] **Step 5: Commit**
  ```bash
  git add src/shared/read-period.ts test/read-period.test.ts
  git commit -m "Add the rules that turn a reading date into a stored range and label"
  ```

---

### Task 2: Read-only role for the chat, writable pool for the Library

**Files:**
- Create: `src/setup/reader-role.ts`, `scripts/setup-reader.ts`
- Modify: `src/db.ts`, `src/server.ts:9-13`, `src/chat/mcp.ts` (child env), `test/setup-db.ts`, `test/helpers/use-test-db.ts`, `test/helpers/test-db.ts`, `package.json`, `.env.example`, `.env` (add `MCP_DATABASE_URL` locally; never committed)
- Test: `test/roles.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // src/db.ts
  export function createPool(url = process.env.MCP_DATABASE_URL): pg.Pool;        // read-only, as today
  export function createWriterPool(url = process.env.DATABASE_URL): pg.Pool;     // no read-only option, max 4, statement_timeout 10000
  // src/setup/reader-role.ts
  export async function ensureReaderRole(admin: pg.Client, readerUrl: string): Promise<void>;
  // src/chat/mcp.ts
  export function childEnv(env?: NodeJS.ProcessEnv): Record<string, string>;     // getDefaultEnvironment() + MCP_DATABASE_URL only
  ```
- `ensureReaderRole` takes role name, password and database name from `readerUrl`; rejects a role name not matching `/^[a-z_][a-z0-9_]*$/`; creates the role `LOGIN` if missing (password via `admin.escapeLiteral`), otherwise sets its password; then `GRANT CONNECT ON DATABASE <db>`, `GRANT USAGE ON SCHEMA public`, `GRANT SELECT ON ALL TABLES IN SCHEMA public` (run while connected to that database). The admin client must be connected to the target database.

- [ ] **Step 1: Write the failing tests** in `test/roles.test.ts` (imports `./helpers/use-test-db.ts` first):
  - `"the reader role cannot write, even without the read-only session option"`: a plain `pg.Client` on `process.env.MCP_DATABASE_URL` (no `options`) running `INSERT INTO authors (name) VALUES ('x')` rejects with `/permission denied/`.
  - `"the reader role can read"`: same client, `SELECT count(*) FROM books` resolves.
  - `"the writer pool can write"`: `createWriterPool()` inserts an author inside `BEGIN … ROLLBACK` without error.
  - `"the MCP child process never gets the writing URL"`: `childEnv({ DATABASE_URL: "w", MCP_DATABASE_URL: "r", PATH: "/bin" })` has `MCP_DATABASE_URL === "r"` and no `DATABASE_URL` key.

- [ ] **Step 2: Run to see them fail**
  Run: `npm test`
  Expected: FAIL (missing `MCP_DATABASE_URL`, `createWriterPool`, `childEnv`).

- [ ] **Step 3: Implement**
  - `src/db.ts`: change `createPool`'s default to `MCP_DATABASE_URL` (error text "MCP_DATABASE_URL is not set (see .env.example)"); add `createWriterPool`.
  - `src/server.ts`: load `.env` unless `MCP_DATABASE_URL` is already set.
  - `src/chat/mcp.ts`: build the transport `env` with `childEnv()`.
  - `src/setup/reader-role.ts`: `ensureReaderRole` as above.
  - `scripts/setup-reader.ts`: loads `.env`, connects an admin `pg.Client` to `DATABASE_URL`, calls `ensureReaderRole(admin, MCP_DATABASE_URL)`, prints "Reader role ready".
  - `test/helpers/use-test-db.ts`: point both `DATABASE_URL` and `MCP_DATABASE_URL` at `reading_log_test` via `testDatabaseUrl`; throw if either is unset.
  - `test/setup-db.ts`: after loading schema and fixture, call `ensureReaderRole` with the test reader URL.
  - `package.json`: `"setup:reader": "node --env-file-if-exists=.env --import tsx scripts/setup-reader.ts"`; add `--test-concurrency=1` to `test` (library tests write to the shared test database).
  - `.env.example`: add `MCP_DATABASE_URL=postgres://reading_log_reader:CHOOSE_A_PASSWORD@localhost:PORT/DATABASE` with a comment "read-only role for the MCP server and chat; create it with npm run setup:reader".
  - `.env` (local only): add `MCP_DATABASE_URL` with a generated password (`openssl rand -hex 16`), then run `npm run setup:reader`.

- [ ] **Step 4: Run to see them pass**
  Run: `npm run setup:reader && npm test`
  Expected: "Reader role ready"; all tests pass, including the existing 34.

- [ ] **Step 5: Commit**
  ```bash
  git add src/db.ts src/server.ts src/chat/mcp.ts src/setup scripts test package.json .env.example
  git commit -m "Run the MCP server and chat as a read-only database role"
  ```

---

### Task 3: Library data access

**Files:**
- Create: `src/library.ts`, `src/shared/types.ts`, `test/helpers/reset-fixture.ts`
- Test: `test/library.test.ts`

**Interfaces:**
- Consumes: `createWriterPool` (Task 2), `toStored`, `defaultLabel`, `ReadPeriodInput` (Task 1).
- Produces (`src/shared/types.ts`, used by API and frontend):
  ```ts
  export interface Author { id: number; name: string; name_alt: string | null }
  export interface AuthorWithCount extends Author { book_count: number }
  export interface BookSummary {
    id: number; title: string; title_alt: string | null; author: Author;
    read_lower: string | null; read_upper: string | null;   // [lower, upperExclusive)
    read_precision: Precision | null; read_label: string | null; excerpt_count: number;
  }
  export interface Excerpt { id: number; book_id: number; text: string; page: number | null; note: string | null }
  export interface BookDetail { book: BookSummary; excerpts: Excerpt[] }
  export interface BookInput {
    title: string; title_alt: string | null;
    author: { id: number } | { new: { name: string; name_alt: string | null } };
    period: ReadPeriodInput; read_label: string | null;
  }
  export interface ExcerptInput { text: string; page: number | null; note: string | null }
  export interface ToolCall { name: string; input: unknown; isError: boolean }   // moved here from src/chat/gemini.ts so the frontend never imports Gemini code
  ```
  `src/chat/gemini.ts` imports and re-exports `ToolCall` from `src/shared/types.ts` instead of declaring it.
- Produces (`src/library.ts`, every function takes a `pg.Pool` from `createWriterPool`):
  ```ts
  export class NotFound extends Error {}
  export class Conflict extends Error {}            // message is shown to the user
  listBooks(db): Promise<BookSummary[]>             // newest read first (lower DESC NULLS LAST), then title
  getBook(db, id): Promise<BookDetail>              // throws NotFound; excerpts by page NULLS LAST, id
  listAuthors(db): Promise<AuthorWithCount[]>       // by name
  createBook(db, input: BookInput): Promise<BookSummary>
  updateBook(db, id, input: BookInput): Promise<{ book: BookSummary; orphanedAuthor: Author | null }>
  deleteBook(db, id): Promise<{ deletedExcerpts: number }>
  updateAuthor(db, id, a: { name: string; name_alt: string | null }): Promise<Author>
  deleteAuthor(db, id): Promise<void>               // Conflict "This author still has books" if any
  createExcerpt(db, bookId, e: ExcerptInput): Promise<Excerpt>
  updateExcerpt(db, id, e: ExcerptInput): Promise<Excerpt>
  deleteExcerpt(db, id): Promise<void>
  ```
  `createBook`/`updateBook` run in one transaction; a `{new}` author is inserted in that transaction. `read_label` is stored as given (the API fills the default when the client sends none). Postgres error `23505` on authors → `Conflict("An author with this name already exists")`. `orphanedAuthor` is the previous author when the book moved and they now have 0 books.

- [ ] **Step 1: Write `test/helpers/reset-fixture.ts`**: `export async function resetFixture(): Promise<void>` — on a writer pool for the test database, `TRUNCATE excerpts, books, authors RESTART IDENTITY CASCADE`, then run `test/fixture.sql` with `search_path` set to `public`.

- [ ] **Step 2: Write the failing tests** in `test/library.test.ts` (`beforeEach(resetFixture)`, `after(resetFixture)`):
  - `createBook` with `{author:{new:{name:"പുതിയ എഴുത്തുകാരൻ",name_alt:"New Writer"}}, period:{kind:"month",year:2026,month:9}, read_label:"Sept 2026"}` → `read_lower "2026-09-01"`, `read_upper "2026-10-01"`, `read_precision "month"`, author id 2.
  - `createBook` with a `{new}` author whose name already exists (`"പരീക്ഷണ എഴുത്തുകാരി"`) rejects with `Conflict`, and `listAuthors` still has 1 author and `listBooks` 1 book (transaction rolled back).
  - Review Focus 1: after creating a book with `{new:{name:"ഗോപാലൻ"}}`, creating another with `{new:{name:"ഗോപാല" + "\u0D28\u0D4D\u200D"}}` (the old chillu form of the same name, written with escapes in the test) rejects with `Conflict`.
  - `updateBook(1, … author:{new:…})` → `orphanedAuthor.id === 1`; `deleteAuthor(1)` then succeeds.
  - `deleteAuthor(1)` on the fixture → `Conflict`.
  - `deleteBook(1)` → `{deletedExcerpts:3}`; `getBook(1)` then throws `NotFound`.
  - `updateExcerpt(999, …)` and `deleteExcerpt(999)` throw `NotFound`.
  - Review Focus 5: `createExcerpt(1, {text: <8,000-char string with "\n\n" paragraphs>, page:null, note:null})` round-trips byte-for-byte through `getBook`.
  - `updateBook(1, {…period:{kind:"none"}, read_label:null})` → `read_lower`, `read_upper`, `read_precision`, `read_label` all `null`.

- [ ] **Step 3: Run to see them fail**
  Run: `npm test`
  Expected: FAIL, module `src/library.ts` not found.

- [ ] **Step 4: Implement `src/shared/types.ts` and `src/library.ts`** as specified. Read `read_period` with `lower(read_period)::text` and `upper(read_period)::text`; write with `daterange($1::date, $2::date, '[)')`.

- [ ] **Step 5: Run to see them pass**
  Run: `npm test`
  Expected: PASS, all tests.

- [ ] **Step 6: Commit**
  ```bash
  git add src/library.ts src/shared/types.ts src/chat/gemini.ts test/library.test.ts test/helpers/reset-fixture.ts
  git commit -m "Add data access to create, change and delete authors, books and excerpts"
  ```

---

### Task 4: HTTP API (Hono) and app server

**Files:**
- Create: `src/app/api.ts`, `src/app/main.ts`
- Delete: `src/chat/web.ts`, `src/chat/main.ts`, `public/index.html`
- Modify: `test/chat.test.ts` (drop the "chat web server" block), `package.json`, `.env.example` (`CHAT_PORT` → `APP_PORT=3030`)
- Test: `test/api.test.ts`

**Interfaces:**
- Consumes: Task 3 functions and types (including `ToolCall`); `answer`, `Conversation` from `src/chat/gemini.ts`; `connectReadingLog`, `ToolBox` from `src/chat/mcp.ts`; `validatePeriod`, `defaultLabel` (Task 1).
- Produces:
  ```ts
  export function createApi(deps: {
    db: pg.Pool;
    chat: (conversationId: string | undefined, message: string) =>
      Promise<{ conversationId: string; reply: string; toolCalls: ToolCall[] }>;
  }): Hono;
  ```
  Routes (JSON in and out; errors as `{ error: string, field?: string }`):

  | Method + path | Body | Success |
  |---|---|---|
  | `GET /api/books` | | `200 BookSummary[]` |
  | `GET /api/books/:id` | | `200 BookDetail` |
  | `POST /api/books` | `BookInput` | `201 BookSummary` |
  | `PUT /api/books/:id` | `BookInput` | `200 { book, orphanedAuthor }` |
  | `DELETE /api/books/:id` | | `200 { deletedExcerpts }` |
  | `GET /api/authors` | | `200 AuthorWithCount[]` |
  | `PUT /api/authors/:id` | `{ name, name_alt }` | `200 Author` |
  | `DELETE /api/authors/:id` | | `204` |
  | `POST /api/books/:id/excerpts` | `ExcerptInput` | `201 Excerpt` |
  | `PUT /api/excerpts/:id` | `ExcerptInput` | `200 Excerpt` |
  | `DELETE /api/excerpts/:id` | | `204` |
  | `POST /api/chat` | `{ conversationId?, message }` | `200` as today |

  Validation with zod: strings trimmed; `title`, author `name`, excerpt `text`, chat `message` required non-empty after trim; `title_alt`, `name_alt`, `note`, `read_label` → `null` when empty after trim; `page` a positive integer or `null`; `period` must pass `validatePeriod` (its message, `field: "period"`); missing `read_label` with a non-`none` period → `defaultLabel(period)`. `NotFound` → 404 `"This item no longer exists"`, `Conflict` → 409 with its message, zod failure → 400 naming the first field, body over 1 MB → 413.
- `src/app/main.ts`: loads `.env`, `createWriterPool()`, `connectReadingLog()`, an in-memory `Map<string, Conversation>` chat handler (same as old `src/chat/main.ts`), mounts `createApi` and `serveStatic({ root: "dist/web" })` with SPA fallback to `dist/web/index.html`, listens on `127.0.0.1:${APP_PORT ?? 3030}`, prints `Reading log: http://localhost:<port>`, closes pool and tools on SIGINT/SIGTERM.

- [ ] **Step 1: Install** `npm i hono @hono/node-server` (latest: hono 5, node-server 2).

- [ ] **Step 2: Write the failing tests** in `test/api.test.ts` using `app.request()` (no listening server), `beforeEach(resetFixture)`, and a stub `chat` that echoes:
  - `GET /api/books` → 200, length 1, `[0].excerpt_count === 3`.
  - `POST /api/books` with `period:{kind:"month",year:2026,month:2}` and no `read_label` → 201, `read_label "Feb 2026"`, `read_upper "2026-03-01"`.
  - Review Focus 2: `POST /api/books` with `title:"   "` → 400, `field:"title"`; `POST /api/books/1/excerpts` with `text:"\n  "` → 400, `field:"text"`; `PUT /api/authors/1` with `name:" "` → 400.
  - Review Focus 3: `POST /api/books` with `period:{kind:"day",date:"2026-02-30"}` → 400 `field:"period"`; with a backwards range → 400 `"The end date is before the start date"`.
  - Review Focus 4: `PUT /api/excerpts/999` and `DELETE /api/books/999` → 404 `"This item no longer exists"`.
  - `DELETE /api/authors/1` → 409 `"This author still has books"`.
  - `DELETE /api/books/1` → 200 `{deletedExcerpts:3}`.
  - `POST /api/books/1/excerpts` with `page:0` → 400 `field:"page"`; with `page:12, note:"  "` → 201, `note:null`.
  - `POST /api/chat` with `{message:"hi"}` → 200 `{reply:"echo hi"}`; with `{message:" "}` → 400.

- [ ] **Step 3: Run to see them fail**
  Run: `npm test`
  Expected: FAIL, module `src/app/api.ts` not found.

- [ ] **Step 4: Implement `src/app/api.ts` and `src/app/main.ts`**; delete the old chat server files and their test block; scripts: `"app": "npm run build && node dist/app/main.js"`, remove `"chat"`.

- [ ] **Step 5: Run to see them pass**
  Run: `npm run typecheck && npm test`
  Expected: PASS, all tests.

- [ ] **Step 6: Commit**
  ```bash
  git add -A src/app src/chat test package.json package-lock.json .env.example public
  git commit -m "Add the Library API and one app server for Library and Chat"
  ```

---

### Task 5: Frontend shell, look and Chat tab

**Files:**
- Create: `web/index.html`, `web/vite.config.ts`, `web/tsconfig.json`, `web/src/main.tsx`, `web/src/App.tsx`, `web/src/api.ts`, `web/src/styles.css`, `web/src/chat/ChatTab.tsx`, `web/src/chat/markdown.ts`
- Modify: `package.json`, `tsconfig.json` (exclude `web`), `README.md` (Chat app section → "App" with `npm run app`, `npm run dev`, `npm run setup:reader`)
- Test: `test/markdown.test.ts`

**Interfaces:**
- Consumes: the API routes and `src/shared/types.ts` (Task 4).
- Produces:
  ```ts
  // web/src/api.ts
  export class ApiError extends Error { status: number; field?: string }
  export const api: {
    books(): Promise<BookSummary[]>; book(id: number): Promise<BookDetail>;
    createBook(b: BookInput): Promise<BookSummary>;
    updateBook(id: number, b: BookInput): Promise<{ book: BookSummary; orphanedAuthor: Author | null }>;
    deleteBook(id: number): Promise<{ deletedExcerpts: number }>;
    authors(): Promise<AuthorWithCount[]>;
    updateAuthor(id: number, a: { name: string; name_alt: string | null }): Promise<Author>;
    deleteAuthor(id: number): Promise<void>;
    createExcerpt(bookId: number, e: ExcerptInput): Promise<Excerpt>;
    updateExcerpt(id: number, e: ExcerptInput): Promise<Excerpt>;
    deleteExcerpt(id: number): Promise<void>;
    chat(conversationId: string | null, message: string): Promise<{ conversationId: string; reply: string; toolCalls: ToolCall[] }>;
  };
  // web/src/chat/markdown.ts
  export function markdown(text: string): string;   // escaped HTML: paragraphs, > quotes, - / 1. lists, **bold**, *em*, _em_
  ```
- `App.tsx`: header "Reading log" with tabs **Library** | **Chat**; tab kept in the URL hash (`#library`, `#chat`), default Library.
- `ChatTab.tsx`: today's behaviour from the deleted `public/index.html` (three example questions, "Looking through your books…", "Looked up N time(s)" details, New chat, Enter to send, Shift+Enter newline).

- [ ] **Step 1: Install** `npm i react react-dom` and `npm i -D vite @vitejs/plugin-react @types/react @types/react-dom concurrently` (latest).

- [ ] **Step 2: Write the failing test** `test/markdown.test.ts`: `markdown("**a** <b>")` → `"<p><strong>a</strong> &lt;b&gt;</p>"`; `markdown("> q1\n> q2")` → `"<blockquote>q1<br>q2</blockquote>"`; `markdown("- x\n- y")` → `"<ul><li>x</li><li>y</li></ul>"`; `markdown("a\n\nb")` → `"<p>a</p><p>b</p>"`.

- [ ] **Step 3: Run to see it fail**
  Run: `node --import tsx --test test/markdown.test.ts`
  Expected: FAIL, module not found.

- [ ] **Step 4: Implement** the files above. `vite.config.ts`: `root: "web"`, `build.outDir: "../dist/web"`, `emptyOutDir: true`, dev server proxy `/api` → `http://127.0.0.1:3030`. `web/tsconfig.json`: `jsx: "react-jsx"`, `moduleResolution: "bundler"`, `allowImportingTsExtensions`, `noEmit`, includes `src` and `../src/shared`. Scripts: `"build": "rm -rf dist && tsc && vite build --config web/vite.config.ts"`, `"typecheck": "tsc --noEmit && tsc -p web"`, `"dev": "concurrently -n api,web \"node --watch --env-file-if-exists=.env --import tsx src/app/main.ts\" \"vite --config web/vite.config.ts\""`. `styles.css` sets the palette and font stack from Global Constraints, with a dark variant under `prefers-color-scheme: dark`.

- [ ] **Step 5: Verify**
  Run: `npm test && npm run typecheck && npm run build && ls dist/web/index.html`
  Expected: tests pass, typecheck clean, file exists.
  Then: start `node dist/app/main.js` in the background; `curl -s localhost:3030/ | grep -o '<title>.*</title>'` → `<title>Reading log</title>`; `curl -s localhost:3030/api/books` returns JSON; stop the server.

- [ ] **Step 6: Commit**
  ```bash
  git add web test/markdown.test.ts package.json package-lock.json tsconfig.json README.md
  git commit -m "Add the React app shell with the Chat tab"
  ```

---

### Task 6: Library tab: book list, book page, excerpts, author, deletes

**Files:**
- Create: `web/src/library/LibraryTab.tsx`, `web/src/library/filter.ts`, `web/src/library/BookList.tsx`, `web/src/library/BookPage.tsx`, `web/src/library/ExcerptForm.tsx`, `web/src/library/AuthorForm.tsx`, `web/src/ui/Dialog.tsx`, `web/src/ui/confirm.tsx`
- Modify: `web/src/App.tsx`, `web/src/styles.css`
- Test: `test/book-filter.test.ts`

**Interfaces:**
- Consumes: `api`, `ApiError` (Task 5); types (Task 3); `describePeriod`, `fromStored` (Task 1) to show "read Sept 2026".
- Produces:
  ```ts
  // web/src/library/filter.ts (pure, tested under node)
  export function filterBooks(books: BookSummary[], query: string): BookSummary[];  // case-insensitive, matches title, title_alt, author name, name_alt; empty query → all
  // web/src/ui/confirm.tsx
  export function useConfirm(): (message: string, confirmLabel: string) => Promise<boolean>;
  ```
- Behaviour:
  - Left column: search box, "+ Book" (opens the book form from Task 7 — until then a disabled button), list rows "title / author · label". Selected book id kept in the hash (`#library/12`).
  - Right column: title, title_alt, author name (button → `AuthorForm`), "read <label>" or "reading date not set"; Edit (Task 7) and Delete; "Excerpts (n)" with "+ Excerpt"; each excerpt shows text with preserved line breaks (`white-space: pre-wrap`), page and note, Edit and Delete.
  - Delete book confirm text: `Delete "<title>" and its <n> excerpt(s)? This can't be undone.`; delete excerpt: `Delete this excerpt? This can't be undone.`; delete author (only shown when book_count is 0 in AuthorForm): `Delete <name>?`.
  - `AuthorForm`: edit name (required) and English name; lists the author's books; 409 shows the message under the name field.
  - Any 404 from the API: toast "This item no longer exists", reload the list, clear the selection if it was the deleted book (Review Focus 4).
  - Empty state: "No books yet. Add your first book." with the "+ Book" button.

- [ ] **Step 1: Write the failing test** `test/book-filter.test.ts` for `filterBooks` from `web/src/library/filter.ts`: query `"mazha"` matches the fixture-shaped book by `title_alt`; `"എഴുത്ത"` matches by author name; `""` returns all; `"zzz"` returns none.

- [ ] **Step 2: Run to see it fail**
  Run: `node --import tsx --test test/book-filter.test.ts`
  Expected: FAIL, module not found.

- [ ] **Step 3: Implement** `filter.ts` and the components.

- [ ] **Step 4: Verify**
  Run: `npm test && npm run typecheck && npm run build`
  Expected: all pass.
  Manual check with `npm run dev` against the real data (Vite URL it prints): the book list shows the real book; open it; add an excerpt with two paragraphs → appears with both paragraphs; edit it; delete it with confirm; open the author form and cancel; open the app in a second tab, delete an excerpt there, then try to edit it in the first tab → "This item no longer exists".
  Record in the commit message body what was checked by hand.

- [ ] **Step 5: Commit**
  ```bash
  git add web test/book-filter.test.ts
  git commit -m "Add the Library tab with book pages, excerpts, authors and deletes"
  ```

---

### Task 7: Book form with reading date and author picker

**Files:**
- Create: `web/src/library/book-form-state.ts`, `web/src/library/BookForm.tsx`, `web/src/library/ReadPeriodField.tsx`, `web/src/library/AuthorPicker.tsx`
- Modify: `web/src/library/BookPage.tsx`, `web/src/library/LibraryTab.tsx` (wire "+ Book" and Edit), `README.md` (Library section: what it does, `npm run setup:reader` once, `npm run app`)
- Test: `test/book-form-state.test.ts`

**Interfaces:**
- Consumes: `defaultLabel`, `describePeriod`, `validatePeriod`, `fromStored`, `nextLabel` (Task 1); `api` (Task 5); `useConfirm` (Task 6).
- Produces:
  ```ts
  // web/src/library/book-form-state.ts (pure, tested under node)
  export interface BookFormState {
    title: string; title_alt: string;
    author: { id: number; label: string } | { new: { name: string; name_alt: string } } | null;
    period: ReadPeriodInput; label: string; labelDefault: string; oneDayShort: boolean;
  }
  export function initialState(book: BookSummary | null): BookFormState;
  export function withPeriod(s: BookFormState, period: ReadPeriodInput): BookFormState;  // label follows via nextLabel
  export function toInput(s: BookFormState): BookInput | { error: string; field: string };
  ```
- Behaviour:
  - Fields: "Title (Malayalam)" required; "Title (English / transliterated)"; Author picker; "When did you read it?"; Save / Cancel.
  - Author picker: type to filter `api.authors()` by either name; last entry `+ New author "<typed text>"` expands Malayalam name (prefilled) + English name inputs.
  - `ReadPeriodField`: segmented control **Day | Month | Year | Range | Not set**; Day → date input; Month → month select (January…December) + year number; Year → year number; Range → From and To date inputs; hint line `Saved as <describePeriod> · label <label>` with an editable label input and a "reset to default" link when label ≠ default.
  - When `oneDayShort` is true, show above the field: "The saved dates end one day early; saving will store the whole month." (or "whole year").
  - After `updateBook` returns `orphanedAuthor`, confirm `"<name> has no books left. Delete this author?"` → `api.deleteAuthor`.
  - 400 with `field` shows the message under that field; 409 shows it under the author picker.

- [ ] **Step 1: Write the failing tests** `test/book-form-state.test.ts`:
  - `initialState(null)` → `period {kind:"none"}`, label `""`.
  - `initialState(<book with read_lower "2026-09-01", read_upper "2026-09-30", read_label "Sept 2026">)` → `period {kind:"month",year:2026,month:9}`, `oneDayShort true`, label `"Sept 2026"`.
  - `withPeriod(<state with label "Sept 2026", labelDefault "Sept 2026">, {kind:"month",year:2026,month:10})` → label `"Oct 2026"`; with label `"My label"` → stays `"My label"`.
  - `toInput` with empty title → `{error, field:"title"}`; with author `null` → `{field:"author"}`; with a valid month state → `BookInput` whose `period` equals the state's and `read_label` equals the label (`null` when empty).

- [ ] **Step 2: Run to see them fail**
  Run: `node --import tsx --test test/book-form-state.test.ts`
  Expected: FAIL, module not found.

- [ ] **Step 3: Implement** `book-form-state.ts` and the three components; wire them into `LibraryTab` and `BookPage`.

- [ ] **Step 4: Verify**
  Run: `npm test && npm run typecheck && npm run build`
  Expected: all pass.
  Manual check with `npm run dev`: open the real September book → Edit shows Month · September 2026 with the "one day early" note → Save → `curl -s localhost:3030/api/books` shows `read_upper "2026-10-01"` for it; add a book with a new author and a Range; change its author to the September book's author → prompt to delete the now-empty author; try an existing author name typed with old chillu → message under the picker.

- [ ] **Step 5: Commit**
  ```bash
  git add web test/book-form-state.test.ts README.md
  git commit -m "Add the book form with reading-date picker and author search"
  ```

---

## Final check (after Task 7)

- `npm test`, `npm run typecheck`, `npm run build` all clean.
- A `git grep` for the real author, book and excerpt words (kept out of the repo, so not listed here) returns nothing.
- `git status` clean; nothing pushed until the owner says so.
