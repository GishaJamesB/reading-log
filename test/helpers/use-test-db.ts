// Import first in every test file: points DATABASE_URL (and so the MCP server
// the tests start) at the test database that test/setup-db.ts prepared.
import { testDatabaseUrl } from "./test-db.ts";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (see .env.example)");
process.env.DATABASE_URL = testDatabaseUrl(process.env.DATABASE_URL);
