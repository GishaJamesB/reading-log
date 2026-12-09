# reading-log

A personal reading log in Postgres (authors, books, excerpts, mostly Malayalam),
an MCP server that lets AI assistants search it, and a small Gemini chat app.

## Database

- `schema.sql` – tables, search indexes, and the `ml_normalize()` trigger that
  stores Malayalam chillu letters in one consistent encoding.
- `seed.sql` – all the data, as INSERT statements. Kept locally only, not committed.
- `backup.sh` – refreshes both files from the running database.

Restore into an empty database:

```sh
psql <db> < schema.sql && psql <db> < seed.sql
```

## MCP server

Read-only tools:

| Tool | Does |
|---|---|
| `search_excerpts` | Find excerpts by word or phrase: exact substring, words in any order, or close misspellings. Optional author/book filter. |
| `list_books` | Books with author, read period and excerpt count; filter by author, title, year or date range. |
| `get_book` | One book and all its excerpts, by id or approximate title. |
| `search_authors` | Authors by Malayalam or English name, with their books. |

Search terms go through the same `ml_normalize()` as stored text, so old and new
chillu encodings match each other.

### Setup

```sh
cp .env.example .env   # fill in your database settings
npm install
npm run setup:reader   # creates the read-only role named in MCP_DATABASE_URL
npm run build
npm test               # builds a separate test database from test/fixture.sql
```

Claude Code picks up the server from `.mcp.json` when you start a session in
this folder, and asks once whether to allow it. It is not available in other
folders. The server reads `.env` from the project folder itself.

The server logs in as the read-only role in `MCP_DATABASE_URL`, and also sets
`default_transaction_read_only=on`, so no tool can change the database.

## App: Library and Chat

One local web app with two tabs:

- **Library** – add, edit and delete authors, books and excerpts.
- **Chat** – ask questions about the reading log; Gemini answers using the MCP
  server's tools.

```sh
# in .env: DATABASE_URL, MCP_DATABASE_URL and GEMINI_API_KEY (see .env.example)
npm run setup:reader   # once: creates the read-only role named in MCP_DATABASE_URL
npm run app            # builds, then open http://localhost:3030
npm run dev            # while changing the code: API with --watch plus Vite (open the URL Vite prints)
```

It listens on 127.0.0.1 only. The Library writes with `DATABASE_URL`; the MCP
server and so the chat log in with `MCP_DATABASE_URL`, a role that can only
read, and they never receive the writing URL. Gemini keeps each conversation
(1 day on the free tier); the app only remembers the latest interaction id, in
memory, until it stops.

- `src/app/api.ts`, `src/app/main.ts` – the JSON API (Hono) and the server.
- `src/library.ts` – the Library's reads and writes.
- `src/shared/read-period.ts` – how "Month · Sept 2026" becomes a stored date
  range and label; used by both the API and the browser.
- `src/chat/mcp.ts` – MCP client: starts the server, lists and calls its tools.
- `src/chat/gemini.ts` – the tool loop with Gemini. The only model-specific file.
- `web/` – the React app (Vite).

### How a question is answered

Gemini never touches the database. It only *asks* for one of the four MCP
tools; the chat app runs the tool and hands the result back. Example:
**"What are the books I read in 2026?"**

```mermaid
sequenceDiagram
    participant B as Browser
    participant A as Chat app
    participant G as Gemini
    participant M as MCP server
    participant P as Postgres

    B->>A: POST /api/chat "What are the books I read in 2026?"
    A->>G: question + instructions + 4 tool descriptions
    G-->>A: function_call list_books {year: 2026}
    A->>M: call list_books {year: 2026} (MCP over stdin/stdout)
    M->>P: SELECT ... WHERE read_period && [2026-01-01, 2026-12-31]
    P-->>M: 1 row
    M-->>A: JSON list of books
    A->>G: function_result + previous_interaction_id
    G-->>A: final answer text
    A-->>B: answer + "Looked up 1 time"
```

1. **Browser → chat app.** The page posts the question to `/api/chat`
   (`src/app/api.ts`).

2. **Chat app → Gemini.** `gemini.ts` sends the question, the system
   instructions, and the four tool descriptions the MCP server reported at
   start-up (`mcp.ts`). Gemini sees only each tool's name, description and
   input schema:

   ```json
   {
     "model": "gemini-4-hydrogen",
     "system_instruction": "You answer questions about the user's personal reading log…",
     "tools": [{ "type": "function", "name": "list_books", "description": "List books in the reading log…",
                 "parameters": { "type": "object", "properties": { "year": { "type": "integer" }, … } } }, …],
     "input": "What are the books I read in 2026?"
   }
   ```

3. **Gemini → chat app: a tool request.** Gemini can't see the data, so
   instead of answering it returns a step asking for a tool:

   ```json
   { "id": "<interaction 1>", "steps": [
       { "type": "function_call", "id": "<call 1>", "name": "list_books", "arguments": { "year": 2026 } } ] }
   ```

4. **Chat app → MCP server.** The app forwards the call over MCP, the same way
   Claude Code or Claude desktop would.

5. **MCP server → Postgres.** `list_books` turns `year: 2026` into a date range
   and runs a read-only query for books whose `read_period` overlaps it:

   ```json
   [{ "id": 1, "title": "<title in Malayalam>", "title_alt": "<title in English>",
      "author": { "name": "<author in Malayalam>", "name_alt": "<author in English>" },
      "read_label": "Sept 2026", "read_from": "2026-09-01", "read_until": "2026-09-30",
      "excerpt_count": 4 }]
   ```

6. **Chat app → Gemini: the result.** The app sends the JSON back, tied to the
   call it answers and to the conversation so far. Tools and instructions go
   again, because Gemini doesn't store them:

   ```json
   { "previous_interaction_id": "<interaction 1>",
     "input": [{ "type": "function_result", "call_id": "<call 1>", "name": "list_books",
                 "result": [{ "type": "text", "text": "[{\"id\":1,\"title\":\"…\",…}]" }] }],
     "tools": [ … ], "system_instruction": "…" }
   ```

7. **Gemini → chat app: the answer.** With the data in hand Gemini writes the
   reply, for example *"In 2026 you read one book: <title> by <author>, in
   September, with 4 saved excerpts."* If it needed more (say, the
   excerpts), it would ask for another tool and steps 3–6 repeat, up to 8
   times per question.

8. **Chat app → browser.** The page shows the answer, with "Looked up 1 time"
   underneath listing `list_books {"year":2026}`.

A follow-up such as *"show me its excerpts"* sends only the new question and
the last interaction id: Gemini keeps the conversation, so it knows "its" means
that book, and asks for `get_book`.
