const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const net = require("node:net");
const path = require("node:path");
const test = require("node:test");
const { Pool } = require("pg");
const { applySchema, resolveSslConfig } = require("../db");

const root = path.join(__dirname, "..");
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const collectionNames = [
  "Haramaya University Institutional Repository",
  "Research Publications & Articles",
  "Theses and Dissertations",
  "Books and Book Chapters",
  "Conferences and Seminars",
  "Other Academic Resources"
];

async function unusedPort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer(child, port) {
  const url = `http://127.0.0.1:${port}/api/collections/tree`;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Test server exited with code ${child.exitCode}`);
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Test server did not become ready");
}

test("collection hierarchy supports descendant browsing and persists sessions across restart", async (t) => {
  if (!TEST_DATABASE_URL) {
    t.skip("Set TEST_DATABASE_URL to run PostgreSQL integration tests");
    return;
  }

  const pool = new Pool({ connectionString: TEST_DATABASE_URL, ssl: resolveSslConfig(TEST_DATABASE_URL) });
  await applySchema(pool);
  await pool.query("TRUNCATE TABLE sessions, recent_views, bookmarks, resources, collections, users RESTART IDENTITY CASCADE");

  await pool.query(
    "INSERT INTO collections (id, name, description, parent_id) VALUES (7, 'Haramaya University Digital Library', 'Root', NULL)"
  );
  await pool.query(
    "INSERT INTO collections (id, name, description, parent_id) VALUES (1, $1, $2, 7)",
    [collectionNames[0], `Description for ${collectionNames[0]}`]
  );
  for (let i = 1; i < collectionNames.length; i += 1) {
    await pool.query(
      "INSERT INTO collections (id, name, description, parent_id) VALUES ($1, $2, $3, 1)",
      [i + 1, collectionNames[i], `Description for ${collectionNames[i]}`]
    );
  }
  const sampleCollectionIds = [2, 3, 5, 2, 4, 6, 2, 1];
  for (let i = 0; i < sampleCollectionIds.length; i += 1) {
    await pool.query(
      `INSERT INTO resources (id,title,author,abstract,year,subject,department,type,language,collection_id,keywords,identifier,access_level)
       VALUES ($1,$2,'Test Author','Test abstract',2024,'Agriculture','Test Department','Article','English',$3,'sample',$4,'Open')`,
      [i + 1, `Sample ${i + 1}`, sampleCollectionIds[i], `TEST-${i + 1}`]
    );
  }
  await pool.query("SELECT setval(pg_get_serial_sequence('collections', 'id'), 7, true)");
  await pool.query("SELECT setval(pg_get_serial_sequence('resources', 'id'), 8, true)");

  const adminPassword = crypto.randomBytes(24).toString("hex");
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.HUL_ADMIN_EMAIL = "admin@example.test";
  process.env.HUL_ADMIN_PASSWORD = adminPassword;
  const { seedIfEmpty } = require("../scripts/init-db");
  await seedIfEmpty({ seedSampleData: false });

  const port = await unusedPort();
  const startServer = () => spawn(process.execPath, [path.join(root, "server.js")], {
    env: { ...process.env, PORT: String(port), DATABASE_URL: TEST_DATABASE_URL },
    stdio: "ignore"
  });
  let child = startServer();
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
    await pool.end();
  });

  await waitForServer(child, port);
  const baseUrl = `http://127.0.0.1:${port}`;
  const tree = await (await fetch(`${baseUrl}/api/collections/tree`)).json();
  const statistics = await (await fetch(`${baseUrl}/api/stats`)).json();

  assert.equal(tree.length, 1);
  assert.equal(tree[0].name, "Haramaya University Digital Library");
  assert.equal(tree[0].resource_count, 8);
  assert.equal(statistics.collections, 6);
  assert.equal(statistics.resources, 8);

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.test", password: adminPassword })
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();

  // Restart server and verify the PostgreSQL-backed session stays valid.
  child.kill();
  await once(child, "exit");
  child = startServer();
  await waitForServer(child, port);

  const meAfterRestart = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  assert.equal(meAfterRestart.status, 200);
});
