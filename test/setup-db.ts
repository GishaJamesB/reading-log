// Runs before the tests (npm's "pretest"): recreates the test database from
// schema.sql and fills it with test/fixture.sql. Only ever touches the
// database named in TEST_DATABASE.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { TEST_DATABASE, testDatabaseUrl } from "./helpers/test-db.ts";
import { ensureReaderRole } from "../src/setup/reader-role.ts";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
const readerUrl = process.env.MCP_DATABASE_URL;
if (!readerUrl) throw new Error("MCP_DATABASE_URL is not set (see .env.example)");

const root = join(import.meta.dirname, "..");
// schema.sql is pg_dump output; drop its psql-only lines (\restrict and the like).
const schema = readFileSync(join(root, "schema.sql"), "utf8")
  .split("\n").filter((line) => !line.startsWith("\\")).join("\n");
const fixture = readFileSync(join(root, "test", "fixture.sql"), "utf8");

const admin = new pg.Client({ connectionString: url });
await admin.connect();
await admin.query(`DROP DATABASE IF EXISTS ${TEST_DATABASE} WITH (FORCE)`);
await admin.query(`CREATE DATABASE ${TEST_DATABASE}`);
await admin.end();

const db = new pg.Client({ connectionString: testDatabaseUrl(url) });
await db.connect();
await db.query(schema);
// pg_dump output empties search_path for the session; restore it for the fixture.
await db.query("SET search_path TO public");
await db.query(fixture);
await ensureReaderRole(db, testDatabaseUrl(readerUrl));
await db.end();
console.log(`Test database ${TEST_DATABASE} ready`);
