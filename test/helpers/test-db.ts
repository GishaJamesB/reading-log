// The tests run against their own database, filled from test/fixture.sql, so
// they never depend on (or reveal) the real reading log.
export const TEST_DATABASE = "reading_log_test";

/** The same server and credentials as `url`, pointed at the test database. */
export function testDatabaseUrl(url: string): string {
  const u = new URL(url);
  u.pathname = `/${TEST_DATABASE}`;
  return u.toString();
}
