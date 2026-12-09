// Import first in every test file: points DATABASE_URL and MCP_DATABASE_URL
// (and so the MCP server the tests start) at the test database that
// test/setup-db.ts prepared.
import { testDatabaseUrl } from "./test-db.ts";

for (const key of ["DATABASE_URL", "MCP_DATABASE_URL"] as const) {
  const url = process.env[key];
  if (!url) throw new Error(`${key} is not set (see .env.example)`);
  process.env[key] = testDatabaseUrl(url);
}
