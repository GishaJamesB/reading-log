#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createPool } from "./db.ts";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getBook, listBooks, searchAuthors, searchExcerpts } from "./queries.ts";

// Load the project's .env (one level up from src/ or dist/) unless the
// environment already provides MCP_DATABASE_URL.
const envFile = join(import.meta.dirname, "..", ".env");
if (!process.env.MCP_DATABASE_URL && existsSync(envFile)) process.loadEnvFile(envFile);

const pool = createPool();
const server = new McpServer({ name: "reading-log", version: "0.1.0" });

const readOnly = { readOnlyHint: true, openWorldHint: false } as const;
const json = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
});
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");

server.registerTool(
  "search_excerpts",
  {
    title: "Search excerpts",
    description:
      "Search saved excerpts from books in the reading log. Excerpts are mostly in Malayalam, " +
      "so search with Malayalam words (translate English ideas into Malayalam first). " +
      "Matches substrings, separate words in any order, and close misspellings. " +
      "Each hit says how it matched: exact, words or similar. Returns full excerpt text with its book and author.",
    inputSchema: {
      query: z.string().trim().min(1).describe("Words or phrase to find, e.g. മഴ"),
      author: z.string().trim().min(1).optional().describe("Only excerpts by this author (Malayalam or English name)"),
      book: z.string().trim().min(1).optional().describe("Only excerpts from this book (Malayalam or English title)"),
      limit: z.number().int().min(1).max(50).default(10),
    },
    annotations: readOnly,
  },
  async (args) => json(await searchExcerpts(pool, args)),
);

server.registerTool(
  "list_books",
  {
    title: "List books",
    description:
      "List books in the reading log with author, when they were read and how many excerpts are saved. " +
      "Newest reads first. Date filters match books whose reading period overlaps the range.",
    inputSchema: {
      author: z.string().trim().min(1).optional().describe("Author name, Malayalam or English"),
      title: z.string().trim().min(1).optional().describe("Book title, Malayalam or English"),
      year: z.number().int().min(1900).max(2100).optional().describe("Books read during this year"),
      from: isoDate.optional().describe("Books read on or after this date (YYYY-MM-DD)"),
      to: isoDate.optional().describe("Books read on or before this date (YYYY-MM-DD)"),
      limit: z.number().int().min(1).max(200).default(50),
    },
    annotations: readOnly,
  },
  async (args) => json(await listBooks(pool, args)),
);

server.registerTool(
  "get_book",
  {
    title: "Get book",
    description:
      "Get one book with all of its saved excerpts, by id or by approximate title (Malayalam or English). " +
      "When looking up by title, other close matches are listed in other_matches.",
    inputSchema: {
      id: z.number().int().positive().optional(),
      title: z.string().trim().min(1).optional(),
    },
    annotations: readOnly,
  },
  async (args) => {
    if (args.id === undefined && args.title === undefined) {
      return { ...json({ error: "Give either id or title" }), isError: true };
    }
    return json((await getBook(pool, args)) ?? { error: "No matching book" });
  },
);

server.registerTool(
  "search_authors",
  {
    title: "Search authors",
    description:
      "Find authors by name (Malayalam or English) and list the books read by each. " +
      "Leave name empty to list every author.",
    inputSchema: {
      name: z.string().trim().min(1).optional(),
      limit: z.number().int().min(1).max(200).default(50),
    },
    annotations: readOnly,
  },
  async (args) => json(await searchAuthors(pool, args)),
);

const shutdown = () => pool.end().finally(() => process.exit(0));
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

await server.connect(new StdioServerTransport());
console.error("reading-log MCP server running on stdio");
