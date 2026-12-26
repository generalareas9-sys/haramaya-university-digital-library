const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const test = require("node:test");

const root = path.join(__dirname, "..");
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

function createLegacyDatabase(databasePath) {
  const db = new DatabaseSync(databasePath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('student','staff','researcher','admin'))
    );
    CREATE TABLE collections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT NOT NULL
    );
    CREATE TABLE resources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      abstract TEXT NOT NULL,
      year INTEGER NOT NULL,
      subject TEXT NOT NULL,
      department TEXT NOT NULL,
      type TEXT NOT NULL,
      language TEXT NOT NULL,
      collection_id INTEGER NOT NULL,
      keywords TEXT NOT NULL,
      identifier TEXT,
      access_level TEXT NOT NULL DEFAULT 'Open',
      FOREIGN KEY(collection_id) REFERENCES collections(id)
    );
  `);
  const insertCollection = db.prepare("INSERT INTO collections (id,name,description) VALUES (?,?,?)");
  collectionNames.forEach((name, index) => insertCollection.run(index + 1, name, `Description for ${name}`));
  const insertResource = db.prepare(`
    INSERT INTO resources
      (id,title,author,abstract,year,subject,department,type,language,collection_id,keywords,identifier,access_level)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
  `);
  [2, 3, 5, 2, 4, 6, 2, 1].forEach((collectionId, index) => {
    insertResource.run(index + 1, `Sample ${index + 1}`, "Test Author", "Test abstract", 2024,
      "Agriculture", "Test Department", "Article", "English", collectionId, "sample", `TEST-${index + 1}`, "Open");
  });
  db.close();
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

test("legacy collection relationships migrate to a browsable hierarchy", async (t) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "hul-classification-"));
  const port = await unusedPort();
  const adminPassword = crypto.randomBytes(24).toString("hex");
  createLegacyDatabase(path.join(directory, "digital-library.sqlite"));
  const startServer = () => spawn(process.execPath, [path.join(root, "server.js")], {
    cwd: directory,
    env: {
      ...process.env,
      PORT: String(port),
      HUL_ADMIN_EMAIL: "admin@example.test",
      HUL_ADMIN_PASSWORD: adminPassword
    },
    stdio: "ignore"
  });
  let child = startServer();
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await once(child, "exit");
    }
    fs.rmSync(directory, { recursive: true, force: true });
  });

  await waitForServer(child, port);
  const baseUrl = `http://127.0.0.1:${port}`;
  const legacyCollections = await (await fetch(`${baseUrl}/api/collections`)).json();
  const tree = await (await fetch(`${baseUrl}/api/collections/tree`)).json();
  const resources = await (await fetch(`${baseUrl}/api/resources?limit=24`)).json();
  const statistics = await (await fetch(`${baseUrl}/api/stats`)).json();

  assert.equal(legacyCollections.length, 6);
  assert.equal(legacyCollections.find((item) => item.id === 1).child_count, 5);
  assert.equal(legacyCollections.find((item) => item.id === 1).resource_count, 1);
  assert.equal(legacyCollections.find((item) => item.id === 1).total_resource_count, 8);
  assert.equal(legacyCollections.find((item) => item.id === 1).parent_name, tree[0].name);
  assert.equal(tree.length, 1);
  assert.equal(tree[0].name, "Haramaya University Digital Library");
  assert.equal(tree[0].resource_count, 8);
  assert.equal(tree[0].children.length, 1);
  assert.equal(tree[0].children[0].name, collectionNames[0]);
  assert.equal(tree[0].children[0].children.length, 5);
  assert.deepEqual(resources.rows.map((row) => row.id), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(resources.rows.map((row) => row.collection_id), [2, 3, 5, 2, 4, 6, 2, 1]);
  assert.equal(resources.rows[0].collection_root_name, tree[0].name);
  assert.equal(statistics.collections, 6);
  assert.equal(statistics.resources, 8);
  assert.equal((await (await fetch(`${baseUrl}/api/resources?collection=${tree[0].id}&limit=24`)).json()).total, 8);
  assert.equal((await (await fetch(`${baseUrl}/api/resources?collection=${tree[0].children[0].id}&limit=24`)).json()).total, 8);
  assert.equal((await (await fetch(`${baseUrl}/api/resources?collection=2&limit=24`)).json()).total, 3);

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "admin@example.test", password: adminPassword })
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  const authHeaders = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  const retainedParentResource = await fetch(`${baseUrl}/api/resources/8`, {
    method: "PUT",
    headers: authHeaders,
    body: JSON.stringify({
      title: "Sample 8", author: "Test Author", abstract: "Test abstract", year: 2024,
      subject: "Agriculture", department: "Test Department", type: "Article", language: "English",
      collection_id: 1, keywords: "sample", identifier: "TEST-8", access_level: "Open"
    })
  });
  assert.equal(retainedParentResource.status, 200);

  const resourcePayload = {
    title: "Test", author: "Test", abstract: "Test", year: 2026, subject: "Agriculture",
    department: "Test", type: "Article", language: "English", collection_id: tree[0].children[0].id,
    keywords: "test", access_level: "Open"
  };
  const rejectedParentAssignment = await fetch(`${baseUrl}/api/resources`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify(resourcePayload)
  });
  assert.equal(rejectedParentAssignment.status, 400);

  const created = await fetch(`${baseUrl}/api/resources`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ ...resourcePayload, collection_id: 2 })
  });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  const detail = await (await fetch(`${baseUrl}/api/resources/${id}`)).json();
  assert.equal(detail.collection_name, collectionNames[1]);
  assert.equal(detail.collection_parent_name, collectionNames[0]);
  assert.equal(detail.collection_root_name, tree[0].name);

  const updated = await fetch(`${baseUrl}/api/resources/${id}`, {
    method: "PUT",
    headers: authHeaders,
    body: JSON.stringify({ ...resourcePayload, title: "Updated Test", collection_id: 2 })
  });
  assert.equal(updated.status, 200);
  const deleted = await fetch(`${baseUrl}/api/resources/${id}`, {
    method: "DELETE",
    headers: authHeaders
  });
  assert.equal(deleted.status, 200);
  assert.equal((await (await fetch(`${baseUrl}/api/resources?limit=24`)).json()).total, 8);

  child.kill();
  await once(child, "exit");
  child = startServer();
  await waitForServer(child, port);
  const hierarchyAfterRestart = await (await fetch(`${baseUrl}/api/collections/tree`)).json();
  assert.equal(hierarchyAfterRestart.length, 1);
  assert.equal(hierarchyAfterRestart[0].children.length, 1);
  assert.equal(hierarchyAfterRestart[0].children[0].children.length, 5);
});
