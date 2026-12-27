const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const net = require("node:net");
const path = require("node:path");
const test = require("node:test");
const { Pool } = require("pg");
const { applySchema, resolveSslConfig } = require("../db");

const root = path.join(__dirname, "..");
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

async function unusedPort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function seedTestDatabase(pool) {
  await applySchema(pool);
  await pool.query("TRUNCATE TABLE sessions, recent_views, bookmarks, resources, collections, users RESTART IDENTITY CASCADE");
  const rootCol = (await pool.query(
    "INSERT INTO collections (id, name, description, parent_id) VALUES (7, 'Haramaya University Digital Library', 'Root', NULL) RETURNING id"
  )).rows[0].id;
  await pool.query(
    "INSERT INTO collections (id, name, description, parent_id) VALUES (1, 'Haramaya University Institutional Repository', 'Repo', $1)",
    [rootCol]
  );
  const children = [
    [2, "Research Publications & Articles"],
    [3, "Theses and Dissertations"],
    [4, "Books and Book Chapters"],
    [5, "Conferences and Seminars"],
    [6, "Other Academic Resources"]
  ];
  for (const [id, name] of children) {
    await pool.query(
      "INSERT INTO collections (id, name, description, parent_id) VALUES ($1, $2, $3, 1)",
      [id, name, `Description for ${name}`]
    );
  }
  await pool.query(`
    INSERT INTO resources (id,title,author,abstract,year,subject,department,type,language,collection_id,keywords,identifier,access_level)
    VALUES (1,'Test resource','Test Author','Test abstract',2024,'Agriculture','College of Agriculture','Article','English',2,'test','TEST-1','Open')
  `);
  await pool.query("SELECT setval(pg_get_serial_sequence('collections', 'id'), 7, true)");
  await pool.query("SELECT setval(pg_get_serial_sequence('resources', 'id'), 1, true)");
}

test("personal library data is owned by its user and admin tools require an administrator", async (t) => {
  if (!TEST_DATABASE_URL) {
    t.skip("Set TEST_DATABASE_URL to run PostgreSQL integration tests");
    return;
  }

  const pool = new Pool({ connectionString: TEST_DATABASE_URL, ssl: resolveSslConfig(TEST_DATABASE_URL) });
  await seedTestDatabase(pool);
  const { seedIfEmpty } = require("../scripts/init-db");
  const port = await unusedPort();
  const adminPassword = "administrator-test-password";
  process.env.DATABASE_URL = TEST_DATABASE_URL;
  process.env.HUL_ADMIN_EMAIL = "admin@example.test";
  process.env.HUL_ADMIN_PASSWORD = adminPassword;
  await seedIfEmpty({ seedSampleData: false });

  const child = spawn(process.execPath, [path.join(root, "server.js")], {
    env: { ...process.env, PORT: String(port), DATABASE_URL: TEST_DATABASE_URL },
    stdio: "ignore"
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
    await pool.end();
  });

  const baseUrl = `http://127.0.0.1:${port}`;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error(`Test server exited with code ${child.exitCode}`);
    try {
      if ((await fetch(`${baseUrl}/api/stats`)).ok) break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 50));
  }

  const register = async (name, email) => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password: "student-password", language: "en" })
    });
    assert.equal(response.status, 201);
    return response.json();
  };
  const firstUser = await register("Student One", "one@example.test");
  const secondUser = await register("Student Two", "two@example.test");
  const authed = (token) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

  assert.equal((await fetch(`${baseUrl}/api/account/library`)).status, 401);
  assert.equal((await fetch(`${baseUrl}/api/admin/users`, { headers: authed(firstUser.token) })).status, 403);
  assert.equal((await fetch(`${baseUrl}/api/admin/collections`, {
    method: "POST", headers: authed(firstUser.token), body: JSON.stringify({ name: "Blocked", description: "Blocked" })
  })).status, 403);
  assert.equal((await fetch(`${baseUrl}/api/resources`, {
    method: "POST", headers: authed(firstUser.token), body: JSON.stringify({})
  })).status, 403);
  assert.equal((await fetch(`${baseUrl}/api/resources/1`, {
    method: "DELETE", headers: authed(firstUser.token)
  })).status, 403);

  assert.equal((await fetch(`${baseUrl}/api/account/bookmarks/1`, { method: "PUT", headers: authed(firstUser.token) })).status, 204);
  assert.equal((await fetch(`${baseUrl}/api/account/bookmarks/1`, { method: "PUT", headers: authed(firstUser.token) })).status, 204);
  assert.equal((await fetch(`${baseUrl}/api/account/recent/1`, {
    method: "POST", headers: authed(firstUser.token), body: "{}"
  })).status, 204);
  const firstLibrary = await (await fetch(`${baseUrl}/api/account/library`, { headers: authed(firstUser.token) })).json();
  assert.deepEqual(firstLibrary.bookmarks.map((resource) => resource.id), [1]);
  assert.deepEqual(firstLibrary.recently_viewed.map((resource) => resource.id), [1]);
  const secondLibrary = await (await fetch(`${baseUrl}/api/account/library`, { headers: authed(secondUser.token) })).json();
  assert.deepEqual(secondLibrary.bookmarks, []);
  assert.deepEqual(secondLibrary.recently_viewed, []);
  assert.equal((await fetch(`${baseUrl}/api/account/bookmarks/999`, {
    method: "PUT", headers: authed(firstUser.token)
  })).status, 404);
  assert.equal((await fetch(`${baseUrl}/api/account/bookmarks/1`, {
    method: "DELETE", headers: authed(firstUser.token)
  })).status, 204);
  assert.deepEqual((await (await fetch(`${baseUrl}/api/account/library`, { headers: authed(firstUser.token) })).json()).bookmarks, []);

  const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.test", password: adminPassword })
  });
  assert.equal(adminLogin.status, 200);
  const { token: adminToken } = await adminLogin.json();
  const staffAccount = await fetch(`${baseUrl}/api/admin/users`, {
    method: "POST", headers: authed(adminToken),
    body: JSON.stringify({ name: "Lecturer Example", email: "lecturer@example.test", password: "lecturer-password", role: "staff" })
  });
  assert.equal(staffAccount.status, 201);
  const staffLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "lecturer@example.test", password: "lecturer-password" })
  });
  assert.equal(staffLogin.status, 200);
  const { token: staffToken, user: staffUser } = await staffLogin.json();
  assert.equal(staffUser.role, "staff");
  assert.equal((await fetch(`${baseUrl}/api/account/library`, { headers: authed(staffToken) })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/admin/users`, { headers: authed(staffToken) })).status, 403);
  assert.equal((await fetch(`${baseUrl}/api/admin/users`, {
    method: "POST", headers: authed(adminToken),
    body: JSON.stringify({ name: "Forbidden Admin", email: "forbidden@example.test", password: "long-password", role: "admin" })
  })).status, 400);
  const createdResource = await fetch(`${baseUrl}/api/resources`, {
    method: "POST", headers: authed(adminToken),
    body: JSON.stringify({
      title: "Just added resource", author: "Test Author", abstract: "Added for ordering test",
      year: 2024, subject: "Agriculture", department: "College of Agriculture", type: "Article",
      language: "English", collection_id: 2, keywords: "test", access_level: "Open"
    })
  });
  assert.equal(createdResource.status, 201);
  const addedList = await (await fetch(`${baseUrl}/api/resources?sort=added&limit=24`)).json();
  assert.equal(addedList.rows[0].title, "Just added resource");

  const logout = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers: authed(firstUser.token), body: "{}" });
  assert.equal(logout.status, 200);
  assert.equal((await fetch(`${baseUrl}/api/account/library`, { headers: authed(firstUser.token) })).status, 401);
});
