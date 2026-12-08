# reading-log

A personal reading log in Postgres (authors, books, excerpts, mostly Malayalam)
and an MCP server so Claude can search it.

## Database

- `schema.sql` – tables, search indexes, and the `ml_normalize()` trigger that
  stores Malayalam chillu letters in one consistent encoding.
- `seed.sql` – all the data, as INSERT statements.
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
npm run build
npm test               # expects the data from seed.sql
```

Claude Code picks up the server from `.mcp.json` when you start a session in
this folder, and asks once whether to allow it. It is not available in other
folders. The server reads `.env` from the project folder itself.

The server connects with `default_transaction_read_only=on`, so no tool can
change the database.
