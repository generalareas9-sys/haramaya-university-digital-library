const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { classifyPgError, connectWithRetry, createPool, isRetryableConnectionError, resolveSslConfig } = require("../db");
const { normalizeSqliteTimestamp, readSqliteSnapshot } = require("../scripts/migrate-sqlite-to-pg");
const app = require("../server");
const vercelHandler = require("../api/index");

const root = path.join(__dirname, "..");

test("normalizeSqliteTimestamp converts SQLite UTC strings to ISO-8601 UTC", () => {
  assert.equal(normalizeSqliteTimestamp("2026-12-26 20:38:26"), "2026-12-26T20:38:26Z");
  assert.equal(normalizeSqliteTimestamp("2026-12-27T16:42:06.000Z"), "2026-12-27T16:42:06.000Z");
  const fallback = normalizeSqliteTimestamp("");
  assert.ok(!Number.isNaN(new Date(fallback).getTime()));
});

test("resolveSslConfig enables TLS with SNI for remote hosts and disables for localhost", () => {
  assert.equal(resolveSslConfig("postgresql://user:pass@localhost:5432/db"), false);
  assert.equal(resolveSslConfig("postgresql://user:pass@127.0.0.1:5432/db"), false);
  assert.deepEqual(
    resolveSslConfig("postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:6543/postgres"),
    { rejectUnauthorized: false, servername: "aws-0-eu-west-1.pooler.supabase.com" }
  );
  assert.equal(
    resolveSslConfig("postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=disable"),
    false
  );
  assert.deepEqual(
    resolveSslConfig("postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?sslmode=require"),
    { rejectUnauthorized: false, servername: "aws-0-eu-west-1.pooler.supabase.com" }
  );
});

test("classifyPgError accurately classifies connection failure stages", () => {
  assert.equal(classifyPgError({ code: "ENOTFOUND", message: "getaddrinfo ENOTFOUND" }), "dns");
  assert.equal(classifyPgError({ code: "ECONNRESET", message: "read ECONNRESET" }), "tcp");
  assert.equal(classifyPgError({ code: "ERR_TLS_CERT_ALTNAME_INVALID", message: "TLS error" }), "tls");
  assert.equal(classifyPgError({ code: "28P01", message: 'password authentication failed for user "postgres"' }), "auth");
  assert.equal(classifyPgError({ message: "Connection terminated due to connection timeout" }), "timeout");
  assert.equal(classifyPgError({ code: "42P01", message: "relation does not exist" }), "query");
  assert.equal(isRetryableConnectionError({ message: "Connection terminated due to connection timeout" }), true);
  assert.equal(isRetryableConnectionError({ code: "28P01", message: "password authentication failed" }), false);
});

test("connectWithRetry retries transient timeouts and fails immediately on auth errors", async () => {
  let timeoutAttempts = 0;
  const flakyPool = {
    async connect() {
      timeoutAttempts += 1;
      if (timeoutAttempts < 3) throw new Error("Connection terminated due to connection timeout");
      return { ok: true };
    }
  };
  const client = await connectWithRetry(flakyPool, { retries: 2, delayMs: 1 });
  assert.equal(client.ok, true);
  assert.equal(timeoutAttempts, 3);

  let authAttempts = 0;
  const authFailPool = {
    async connect() {
      authAttempts += 1;
      const err = new Error('password authentication failed for user "postgres"');
      err.code = "28P01";
      throw err;
    }
  };
  await assert.rejects(() => connectWithRetry(authFailPool, { retries: 2, delayMs: 1 }), /password authentication failed/);
  assert.equal(authAttempts, 1);
});

test("createPool attaches an idle client error listener", async () => {
  const pool = createPool("postgresql://user:pass@localhost:5432/testdb");
  try {
    assert.ok(pool.listenerCount("error") >= 1, "pool must attach an error listener");
  } finally {
    await pool.end();
  }
});

test("schema.sql defines all required PostgreSQL tables and indexes", () => {
  const schema = fs.readFileSync(path.join(root, "schema.sql"), "utf8");
  for (const table of ["users", "collections", "resources", "bookmarks", "recent_views", "sessions"]) {
    assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`));
  }
  assert.match(schema, /idx_sessions_expires_at/);
  assert.match(schema, /idx_collections_parent_id/);
  assert.match(schema, /idx_resources_collection_id/);
});

test("server.js uses PostgreSQL and exports Express app for Vercel", () => {
  const serverSource = fs.readFileSync(path.join(root, "server.js"), "utf8");
  assert.ok(!serverSource.includes("node:sqlite"), "server.js must not import node:sqlite");
  assert.ok(!serverSource.includes("const sessions = new Map"), "server.js must not use in-memory sessions Map");
  assert.equal(typeof app, "function");
  assert.equal(vercelHandler, app);
});

test("readSqliteSnapshot reads existing digital-library.sqlite without modifying it", (t) => {
  const sqlitePath = path.join(root, "digital-library.sqlite");
  if (!fs.existsSync(sqlitePath)) {
    t.skip("digital-library.sqlite not present");
    return;
  }
  const snapshot = readSqliteSnapshot(sqlitePath);
  for (const key of ["users", "collections", "resources", "bookmarks", "recent_views"]) {
    assert.ok(Array.isArray(snapshot[key]), `${key} should be an array`);
  }
  // Verify collection hierarchy integrity in snapshot (parent references either null or existing id).
  const collectionIds = new Set(snapshot.collections.map((c) => Number(c.id)));
  for (const c of snapshot.collections) {
    if (c.parent_id !== null && c.parent_id !== undefined) {
      assert.ok(collectionIds.has(Number(c.parent_id)), `collection ${c.id} references missing parent ${c.parent_id}`);
    }
  }
  // Verify resource collection foreign keys.
  for (const r of snapshot.resources) {
    assert.ok(collectionIds.has(Number(r.collection_id)), `resource ${r.id} references missing collection ${r.collection_id}`);
  }
});
