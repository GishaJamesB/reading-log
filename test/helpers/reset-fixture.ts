// Puts the test database back to exactly test/fixture.sql, for tests that write.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";

const fixture = readFileSync(join(import.meta.dirname, "..", "fixture.sql"), "utf8");

export async function resetFixture(): Promise<void> {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  try {
    await c.query("SET search_path TO public");
    await c.query("TRUNCATE excerpts, books, authors RESTART IDENTITY CASCADE");
    await c.query(fixture);
  } finally {
    await c.end();
  }
}
