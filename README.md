# reading-log

My reading log: books, authors and excerpts (mostly Malayalam) in Postgres, with

- **Library** – a web page to add, edit and delete books, authors and excerpts.
- **Chat** – ask questions about the books; Gemini answers by looking them up.
- **MCP server** – read-only search tools, used by the chat and by Claude.

## Run it

```sh
cp .env.example .env   # fill in the values
npm install
npm run setup:reader   # once
npm run app            # http://localhost:3030
npm test
```

## How a question is answered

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

1. The question goes to Gemini along with the list of MCP tools.
2. Gemini asks for a tool, e.g. `list_books {year: 2026}`.
3. The app runs it on the MCP server, which reads the database.
4. The result goes back to Gemini, which writes the answer.
