import pg from "pg";

// bigint ids and counts fit comfortably in a JS number here.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export type Db = Pick<pg.Pool, "query">;

/** A pool whose every transaction is read-only, so no tool can change data. */
export function createPool(url = process.env.DATABASE_URL): pg.Pool {
  if (!url) throw new Error("DATABASE_URL is not set (see .env.example)");
  return new pg.Pool({
    connectionString: url,
    max: 4,
    options: "-c default_transaction_read_only=on -c statement_timeout=10000",
  });
}
