import "./helpers/use-test-db.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { createWriterPool } from "../src/db.ts";
import { childEnv } from "../src/chat/mcp.ts";

async function asReader<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  // A plain client with no read-only session option: only the role's grants protect the data.
  const c = new pg.Client({ connectionString: process.env.MCP_DATABASE_URL });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}

test("the reader role cannot write, even without the read-only session option", async () => {
  await asReader((c) => assert.rejects(c.query("INSERT INTO authors (name) VALUES ('x')"), /permission denied/));
});

test("the reader role can read", async () => {
  const { rows } = await asReader((c) => c.query("SELECT count(*)::int AS n FROM books"));
  assert.ok(rows[0].n >= 1);
});

test("the writer pool can write", async () => {
  const pool = createWriterPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("INSERT INTO authors (name) VALUES ('roles test author')");
    await client.query("ROLLBACK");
  } finally {
    client.release();
    await pool.end();
  }
});

test("the MCP child process never gets the writing URL", () => {
  const env = childEnv({ DATABASE_URL: "w", MCP_DATABASE_URL: "r", PATH: "/bin" });
  assert.equal(env.MCP_DATABASE_URL, "r");
  assert.ok(!("DATABASE_URL" in env));
});
