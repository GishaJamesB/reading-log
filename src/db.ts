import pg from "pg";

// bigint ids and counts fit comfortably in a JS number here.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export type Db = Pick<pg.Pool, "query">;

/**
 * The MCP server's pool: it logs in as the read-only role (MCP_DATABASE_URL),
 * and every transaction is also read-only, so no tool can change data.
 */
export function createPool(url = process.env.MCP_DATABASE_URL): pg.Pool {
  if (!url) throw new Error("MCP_DATABASE_URL is not set (see .env.example)");
  return new pg.Pool({
    connectionString: url,
    max: 4,
    options: "-c default_transaction_read_only=on -c statement_timeout=10000",
  });
}

/** The Library's pool, which can write. Only the Library API uses it. */
export function createWriterPool(url = process.env.DATABASE_URL): pg.Pool {
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  return new pg.Pool({ connectionString: url, max: 4, options: "-c statement_timeout=10000" });
}
