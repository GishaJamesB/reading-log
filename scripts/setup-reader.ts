// npm run setup:reader — creates the read-only role named in MCP_DATABASE_URL,
// connecting as the owner in DATABASE_URL. Safe to run again.
import pg from "pg";
import { ensureReaderRole } from "../src/setup/reader-role.ts";

const { DATABASE_URL, MCP_DATABASE_URL } = process.env;
if (!DATABASE_URL || !MCP_DATABASE_URL) throw new Error("Set DATABASE_URL and MCP_DATABASE_URL in .env");
const admin = new pg.Client({ connectionString: DATABASE_URL });
await admin.connect();
try {
  await ensureReaderRole(admin, MCP_DATABASE_URL);
} finally {
  await admin.end();
}
console.log("Reader role ready");
