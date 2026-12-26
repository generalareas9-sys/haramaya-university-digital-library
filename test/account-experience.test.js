const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const test = require("node:test");

const root = path.join(__dirname, "..");

async function unusedPort() {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

function createDatabase(databasePath) {
  const db = new DatabaseSync(databasePath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('student','staff','researcher','admin'))
    );
    CREATE TABLE collections (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT NOT NULL);
    CREATE TABLE resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, author TEXT NOT NULL, abstract TEXT NOT NULL,
      year INTEGER NOT NULL, subject TEXT NOT NULL, department TEXT NOT NULL, type TEXT NOT NULL,
      language TEXT NOT NULL, collection_id INTEGER NOT NULL, keywords TEXT NOT NULL, identifier TEXT,
      access_level TEXT NOT NULL DEFAULT 'Open', FOREIGN KEY(collection_id) REFERENCES collections(id)
    );
  `);
  const insertCollection = db.prepare("INSERT INTO collections (name, description) VALUES (?, ?)");
  [
    "Haramaya University Institutional Repository", "Research Publications & Articles", "Theses and Dissertations",
    "Books and Book Chapters", "Conferences and Seminars", "Other Academic Resources"
  ].forEach((name) => insertCollection.run(name, `Description for ${name}`));
  db.prepare(`
    INSERT INTO resources (title,author,abstract,year,subject,department,type,language,collection_id,keywords,identifier,access_level)
    VALUES ('Test resource','Test Author','Test abstract',2024,'Agriculture','College of Agriculture','Article','English',2,'test','TEST-1','Open')
  `).run();
  db.close();
}

test("personal library data is owned by its user and admin tools require an administrator", async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "hul-account-"));
  const port = await unusedPort();
  const adminPassword = "administrator-test-password";
  createDatabase(path.join(directory, "digital-library.sqlite"));
  const child = spawn(process.execPath, [path.join(root, "server.js")], {
    cwd: directory,
    env: { ...process.env, PORT: String(port), HUL_ADMIN_EMAIL: "admin@example.test", HUL_ADMIN_PASSWORD: adminPassword },
    stdio: "ignore"
  });
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
    fs.rmSync(directory, { recursive: true, force: true });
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
    const { token, user } = await response.json();
    return { token, user };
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
  const createdCollection = await fetch(`${baseUrl}/api/admin/collections`, {
    method: "POST", headers: authed(adminToken),
    body: JSON.stringify({ name: "Temporary category", description: "Created by the test", parent_id: 1 })
  });
  assert.equal(createdCollection.status, 201);
  const { id: collectionId } = await createdCollection.json();
  assert.equal((await fetch(`${baseUrl}/api/admin/collections/${collectionId}`, {
    method: "PUT", headers: authed(adminToken),
    body: JSON.stringify({ name: "Invalid cycle", description: "Rejected", parent_id: collectionId })
  })).status, 400);
  assert.equal((await fetch(`${baseUrl}/api/admin/collections/${collectionId}`, {
    method: "PUT", headers: authed(adminToken),
    body: JSON.stringify({ name: "Updated category", description: "Updated by the test", parent_id: 1 })
  })).status, 200);
  assert.equal((await fetch(`${baseUrl}/api/admin/collections/${collectionId}`, {
    method: "DELETE", headers: authed(adminToken)
  })).status, 204);
  assert.equal((await fetch(`${baseUrl}/api/admin/collections/2`, {
    method: "DELETE", headers: authed(adminToken)
  })).status, 409);

  const logout = await fetch(`${baseUrl}/api/auth/logout`, { method: "POST", headers: authed(firstUser.token), body: "{}" });
  assert.equal(logout.status, 200);
  assert.equal((await fetch(`${baseUrl}/api/account/library`, { headers: authed(firstUser.token) })).status, 401);
});
