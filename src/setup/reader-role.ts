// Creates (or updates) the read-only role the MCP server and chat log in as.
// Its name, password and database come from MCP_DATABASE_URL.
import type pg from "pg";

/** `admin` must be connected, with rights to manage roles, to the database in `readerUrl`. */
export async function ensureReaderRole(admin: pg.Client, readerUrl: string): Promise<void> {
  const u = new URL(readerUrl);
  const role = decodeURIComponent(u.username);
  const password = decodeURIComponent(u.password);
  const database = decodeURIComponent(u.pathname.slice(1));
  const name = /^[a-z_][a-z0-9_]*$/;
  if (!name.test(role)) throw new Error(`Unsupported role name in MCP_DATABASE_URL: ${role}`);
  if (!name.test(database)) throw new Error(`Unsupported database name in MCP_DATABASE_URL: ${database}`);
  if (!password) throw new Error("MCP_DATABASE_URL needs a password");

  const pw = admin.escapeLiteral(password);
  const { rowCount } = await admin.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
  await admin.query(rowCount
    ? `ALTER ROLE ${role} WITH LOGIN PASSWORD ${pw}`
    : `CREATE ROLE ${role} WITH LOGIN PASSWORD ${pw}`);
  await admin.query(`GRANT CONNECT ON DATABASE ${database} TO ${role}`);
  await admin.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
  await admin.query(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${role}`);
}
