const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { applySchema, classifyPgError, closePool, connectWithRetry, createPool, loadLocalEnv } = require("../db");

loadLocalEnv();

function normalizeSqliteTimestamp(value) {
  if (!value) return new Date().toISOString();
  const str = String(value).trim();
  if (!str) return new Date().toISOString();
  // SQLite datetime('now') produces UTC 'YYYY-MM-DD HH:MM:SS' without timezone marker.
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(str)) {
    return `${str.replace(" ", "T")}Z`;
  }
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toISOString();
  }
  return parsed.toISOString();
}

function readSqliteSnapshot(sqlitePath) {
  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database not found at: ${sqlitePath}`);
  }
  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  try {
    const userColumns = sqlite.prepare("PRAGMA table_info(users)").all().map((c) => c.name);
    const hasUserLanguage = userColumns.includes("language");
    const collectionColumns = sqlite.prepare("PRAGMA table_info(collections)").all().map((c) => c.name);
    const hasParentId = collectionColumns.includes("parent_id");
    const resourceColumns = sqlite.prepare("PRAGMA table_info(resources)").all().map((c) => c.name);
    const hasCreatedAt = resourceColumns.includes("created_at");

    const tableNames = new Set(
      sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name)
    );

    const users = sqlite.prepare(
      `SELECT id, name, email, password_hash, role, ${hasUserLanguage ? "COALESCE(NULLIF(language, ''), 'en')" : "'en'"} AS language FROM users ORDER BY id`
    ).all();

    const collections = sqlite.prepare(
      `SELECT id, name, description, ${hasParentId ? "parent_id" : "NULL"} AS parent_id FROM collections ORDER BY id`
    ).all();

    const resources = sqlite.prepare(
      `SELECT id, title, author, abstract, year, subject, department, type, language, collection_id, keywords, identifier, access_level, ${hasCreatedAt ? "created_at" : "NULL"} AS created_at FROM resources ORDER BY id`
    ).all();

    const bookmarks = tableNames.has("bookmarks")
      ? sqlite.prepare("SELECT user_id, resource_id, created_at FROM bookmarks ORDER BY user_id, resource_id").all()
      : [];

    const recent_views = tableNames.has("recent_views")
      ? sqlite.prepare("SELECT user_id, resource_id, viewed_at FROM recent_views ORDER BY user_id, resource_id").all()
      : [];

    return { users, collections, resources, bookmarks, recent_views };
  } finally {
    sqlite.close();
  }
}

async function syncIdentitySequence(client, tableName, columnName = "id") {
  const maxResult = await client.query(`SELECT COALESCE(MAX(${columnName}), 0)::int AS max_id FROM ${tableName}`);
  const maxId = maxResult.rows[0].max_id;
  if (maxId > 0) {
    await client.query(
      `SELECT setval(pg_get_serial_sequence($1, $2), $3, true)`,
      [tableName, columnName, maxId]
    );
  } else {
    await client.query(
      `SELECT setval(pg_get_serial_sequence($1, $2), 1, false)`,
      [tableName, columnName]
    );
  }
}

async function verifyMigration(client, snapshot) {
  const checks = [];
  for (const table of ["users", "collections", "resources", "bookmarks", "recent_views"]) {
    const result = await client.query(`SELECT COUNT(*)::int AS count FROM ${table}`);
    const pgCount = result.rows[0].count;
    const sqliteCount = snapshot[table].length;
    checks.push({ table, sqliteCount, pgCount, ok: pgCount >= sqliteCount });
  }

  const missingRelationships = [];

  // Verify every collection ID and parent_id relationship exists in PostgreSQL.
  const pgCollections = await client.query("SELECT id, parent_id FROM collections");
  const pgCollectionMap = new Map(pgCollections.rows.map((r) => [Number(r.id), r.parent_id === null ? null : Number(r.parent_id)]));
  for (const c of snapshot.collections) {
    const id = Number(c.id);
    const expectedParent = c.parent_id === null || c.parent_id === undefined ? null : Number(c.parent_id);
    if (!pgCollectionMap.has(id)) {
      missingRelationships.push(`Missing collection id=${id}`);
    } else if (pgCollectionMap.get(id) !== expectedParent) {
      missingRelationships.push(`Collection id=${id} parent_id mismatch (expected=${expectedParent}, actual=${pgCollectionMap.get(id)})`);
    }
  }

  // Verify every resource ID and collection_id exists in PostgreSQL.
  const pgResources = await client.query("SELECT id, collection_id FROM resources");
  const pgResourceMap = new Map(pgResources.rows.map((r) => [Number(r.id), Number(r.collection_id)]));
  for (const r of snapshot.resources) {
    const id = Number(r.id);
    if (!pgResourceMap.has(id)) {
      missingRelationships.push(`Missing resource id=${id}`);
    } else if (pgResourceMap.get(id) !== Number(r.collection_id)) {
      missingRelationships.push(`Resource id=${id} collection_id mismatch`);
    }
  }

  // Verify bookmarks and recent_views pairs.
  const pgBookmarks = await client.query("SELECT user_id, resource_id FROM bookmarks");
  const bookmarkSet = new Set(pgBookmarks.rows.map((r) => `${r.user_id}:${r.resource_id}`));
  for (const b of snapshot.bookmarks) {
    if (!bookmarkSet.has(`${b.user_id}:${b.resource_id}`)) {
      missingRelationships.push(`Missing bookmark (${b.user_id}, ${b.resource_id})`);
    }
  }

  const pgRecent = await client.query("SELECT user_id, resource_id FROM recent_views");
  const recentSet = new Set(pgRecent.rows.map((r) => `${r.user_id}:${r.resource_id}`));
  for (const v of snapshot.recent_views) {
    if (!recentSet.has(`${v.user_id}:${v.resource_id}`)) {
      missingRelationships.push(`Missing recent_view (${v.user_id}, ${v.resource_id})`);
    }
  }

  return { checks, missingRelationships };
}

async function migrateSqliteToPostgres({ sqlitePath, connectionString, dryRun = false }) {
  const snapshot = readSqliteSnapshot(sqlitePath);

  if (dryRun) {
    console.log("Dry run complete. Source SQLite snapshot:");
    for (const [table, rows] of Object.entries(snapshot)) {
      console.log(`  - ${table}: ${rows.length} rows`);
    }
    return { dryRun: true, snapshot };
  }

  const pool = createPool(connectionString);
  let client = null;
  let transactionStarted = false;
  try {
    client = await connectWithRetry(pool, { retries: 2, delayMs: 1500 });
    await client.query("BEGIN");
    transactionStarted = true;
    await applySchema(client);

    // 1. Migrate users (preserving IDs, password hashes, roles, and language preferences).
    const existingByEmail = await client.query("SELECT id, email FROM users");
    const emailToId = new Map(existingByEmail.rows.map((r) => [String(r.email).toLowerCase(), Number(r.id)]));

    let insertedUsers = 0;
    for (const user of snapshot.users) {
      const normalizedEmail = String(user.email).trim().toLowerCase();
      const existingId = emailToId.get(normalizedEmail);
      if (existingId !== undefined && existingId !== Number(user.id)) {
        throw new Error(
          `Conflict detected for user id=${user.id}: email already exists in PostgreSQL under id=${existingId}. Resolve manually before migrating.`
        );
      }
      const language = ["en", "om", "am"].includes(user.language) ? user.language : "en";
      const result = await client.query(
        `INSERT INTO users (id, name, email, password_hash, role, language)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING`,
        [Number(user.id), user.name, normalizedEmail, user.password_hash, user.role, language]
      );
      insertedUsers += result.rowCount;
    }

    // 2. Migrate collections in two passes so parent_id references work in any ID order.
    let insertedCollections = 0;
    for (const collection of snapshot.collections) {
      const result = await client.query(
        `INSERT INTO collections (id, name, description, parent_id)
         VALUES ($1, $2, $3, NULL)
         ON CONFLICT (id) DO NOTHING`,
        [Number(collection.id), collection.name, collection.description]
      );
      insertedCollections += result.rowCount;
    }
    for (const collection of snapshot.collections) {
      if (collection.parent_id !== null && collection.parent_id !== undefined) {
        await client.query(
          `UPDATE collections SET parent_id = $1 WHERE id = $2 AND parent_id IS NULL`,
          [Number(collection.parent_id), Number(collection.id)]
        );
      }
    }

    // 3. Migrate resources (preserving IDs, metadata, collection_id, and UTC created_at).
    let insertedResources = 0;
    for (const resource of snapshot.resources) {
      const result = await client.query(
        `INSERT INTO resources
          (id, title, author, abstract, year, subject, department, type, language, collection_id, keywords, identifier, access_level, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (id) DO NOTHING`,
        [
          Number(resource.id),
          resource.title,
          resource.author,
          resource.abstract,
          Number(resource.year),
          resource.subject,
          resource.department,
          resource.type,
          resource.language,
          Number(resource.collection_id),
          resource.keywords,
          resource.identifier || null,
          resource.access_level || "Open",
          normalizeSqliteTimestamp(resource.created_at)
        ]
      );
      insertedResources += result.rowCount;
    }

    // 4. Migrate bookmarks.
    let insertedBookmarks = 0;
    for (const bookmark of snapshot.bookmarks) {
      const result = await client.query(
        `INSERT INTO bookmarks (user_id, resource_id, created_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, resource_id) DO NOTHING`,
        [Number(bookmark.user_id), Number(bookmark.resource_id), normalizeSqliteTimestamp(bookmark.created_at)]
      );
      insertedBookmarks += result.rowCount;
    }

    // 5. Migrate recent_views.
    let insertedRecent = 0;
    for (const view of snapshot.recent_views) {
      const result = await client.query(
        `INSERT INTO recent_views (user_id, resource_id, viewed_at)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id, resource_id) DO NOTHING`,
        [Number(view.user_id), Number(view.resource_id), normalizeSqliteTimestamp(view.viewed_at)]
      );
      insertedRecent += result.rowCount;
    }

    // 6. Synchronize identity sequences so future inserts never collide with migrated IDs.
    await syncIdentitySequence(client, "users");
    await syncIdentitySequence(client, "collections");
    await syncIdentitySequence(client, "resources");

    // 7. Verify row counts and foreign-key relationships before committing.
    const verification = await verifyMigration(client, snapshot);
    const failedCounts = verification.checks.filter((c) => !c.ok);
    if (failedCounts.length || verification.missingRelationships.length) {
      throw new Error(
        `Migration verification failed: ${JSON.stringify({ failedCounts, missingRelationships: verification.missingRelationships })}`
      );
    }

    await client.query("COMMIT");
    transactionStarted = false;

    console.log("Migration committed and verified successfully.");
    console.log("Inserted this run:");
    console.log(`  - users: ${insertedUsers}`);
    console.log(`  - collections: ${insertedCollections}`);
    console.log(`  - resources: ${insertedResources}`);
    console.log(`  - bookmarks: ${insertedBookmarks}`);
    console.log(`  - recent_views: ${insertedRecent}`);
    console.log("Row count verification (SQLite -> PostgreSQL):");
    for (const check of verification.checks) {
      console.log(`  - ${check.table}: ${check.sqliteCount} -> ${check.pgCount} [OK]`);
    }

    return {
      dryRun: false,
      inserted: {
        users: insertedUsers,
        collections: insertedCollections,
        resources: insertedResources,
        bookmarks: insertedBookmarks,
        recent_views: insertedRecent
      },
      verification
    };
  } catch (error) {
    if (client && transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // Ignore rollback errors.
      }
    }
    const category = classifyPgError(error);
    error.message = `[category=${category}] ${error.message}`;
    throw error;
  } finally {
    if (client) client.release();
    await pool.end();
    await closePool();
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const sqliteArg = args.find((arg) => arg.startsWith("--sqlite="));
  const sqlitePath = sqliteArg
    ? path.resolve(sqliteArg.slice("--sqlite=".length))
    : path.resolve(process.env.SQLITE_PATH || path.join(__dirname, "..", "digital-library.sqlite"));

  migrateSqliteToPostgres({
    sqlitePath,
    connectionString: process.env.DIRECT_URL || process.env.DATABASE_URL,
    dryRun
  }).catch((error) => {
    console.error("Migration failed:", error.message);
    process.exitCode = 1;
  });
}

module.exports = {
  migrateSqliteToPostgres,
  normalizeSqliteTimestamp,
  readSqliteSnapshot
};
