// Uses a stand-in client that only records SQL, so no real role is ever changed.
import { test } from "node:test";
import assert from "node:assert/strict";
import type pg from "pg";
import { ensureReaderRole } from "../src/setup/reader-role.ts";

function fakeAdmin(role: { current?: boolean; superuser?: boolean; ownsTables?: boolean; exists?: boolean }) {
  const sent: string[] = [];
  const client = {
    escapeLiteral: (s: string) => `'${s}'`,
    async query(sql: string) {
      sent.push(sql);
      if (/current_user/.test(sql)) {
        return { rowCount: 1, rows: [{
          is_current: !!role.current, superuser: !!role.superuser, owns_tables: !!role.ownsTables, exists: role.exists ?? true,
        }] };
      }
      return { rowCount: 0, rows: [] };
    },
  };
  return { client: client as unknown as pg.Client, sent };
}
const url = "postgres://reading_log_reader:pw@localhost:5433/books";
const changesRole = (sent: string[]) => sent.some((q) => /ALTER ROLE|CREATE ROLE|GRANT/.test(q));

for (const [why, role] of [
  ["the login running setup", { current: true }],
  ["a superuser", { superuser: true }],
  ["a role that owns tables", { ownsTables: true }],
] as const) {
  test(`setup refuses ${why} and changes nothing`, async () => {
    const { client, sent } = fakeAdmin(role);
    await assert.rejects(ensureReaderRole(client, url), /not a read-only role/);
    assert.equal(changesRole(sent), false);
  });
}

test("setup on an existing reader revokes everything before granting SELECT", async () => {
  const { client, sent } = fakeAdmin({});
  await ensureReaderRole(client, url);
  const revoke = sent.findIndex((q) => /REVOKE ALL ON ALL TABLES/.test(q));
  const grant = sent.findIndex((q) => /GRANT SELECT/.test(q));
  assert.ok(revoke >= 0 && revoke < grant);
});
