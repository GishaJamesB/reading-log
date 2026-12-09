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

  // Never repurpose a role that can write: that would re-password it and hand
  // the chat a login with write access.
  const { rows: [r] } = await admin.query(`
    SELECT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $1::text) AS exists,
           $1::text = current_user AS is_current,
           COALESCE((SELECT rolsuper FROM pg_roles WHERE rolname = $1::text), false) AS superuser,
           EXISTS (SELECT 1 FROM pg_tables WHERE tableowner = $1::text) AS owns_tables`, [role]);
  if (r.is_current || r.superuser || r.owns_tables) {
    throw new Error(`${role} is not a read-only role: use a separate role name in MCP_DATABASE_URL`);
  }

  const pw = admin.escapeLiteral(password);
  await admin.query(r.exists
    ? `ALTER ROLE ${role} WITH LOGIN PASSWORD ${pw}`
    : `CREATE ROLE ${role} WITH LOGIN PASSWORD ${pw}`);
  await admin.query(`GRANT CONNECT ON DATABASE ${database} TO ${role}`);
  await admin.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
  await admin.query(`REVOKE ALL ON ALL TABLES IN SCHEMA public FROM ${role}`);
  await admin.query(`GRANT SELECT ON ALL TABLES IN SCHEMA public TO ${role}`);
}
