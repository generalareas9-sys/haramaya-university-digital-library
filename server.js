const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");

const app = express();
const db = new DatabaseSync("digital-library.sqlite");
const ROOT_COLLECTION_NAME = "Haramaya University Digital Library";

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "public")));

db.exec(`
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('student','staff','researcher','admin')),
    language TEXT NOT NULL DEFAULT 'en'
  );
  CREATE TABLE IF NOT EXISTS collections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    parent_id INTEGER REFERENCES collections(id) ON DELETE SET NULL
  );
  CREATE TABLE IF NOT EXISTS resources (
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
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY(collection_id) REFERENCES collections(id)
  );
  CREATE TABLE IF NOT EXISTS bookmarks (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, resource_id)
  );
  CREATE TABLE IF NOT EXISTS recent_views (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    resource_id INTEGER NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
    viewed_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, resource_id)
  );
`);

if (!db.prepare("PRAGMA table_info(collections)").all().some((column) => column.name === "parent_id")) {
  db.exec("ALTER TABLE collections ADD COLUMN parent_id INTEGER REFERENCES collections(id) ON DELETE SET NULL");
}
if (!db.prepare("PRAGMA table_info(resources)").all().some((column) => column.name === "created_at")) {
  db.exec("ALTER TABLE resources ADD COLUMN created_at TEXT NOT NULL DEFAULT ''");
}
db.exec("UPDATE resources SET created_at = datetime('now') WHERE created_at = ''");

try { db.exec("ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'en'"); } catch {}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored) return false;
  if (!stored.startsWith("scrypt:")) {
    return crypto.createHash("sha256").update(password).digest("hex") === stored;
  }
  const [, salt, expected] = stored.split(":");
  const actual = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
}

const collectionCount = db.prepare("SELECT COUNT(*) AS count FROM collections").get().count;
if (!collectionCount) {
  const insertCollection = db.prepare("INSERT INTO collections (name, description) VALUES (?, ?)");
  const collections = [
    ["Haramaya University Institutional Repository", "The central repository for university research outputs, theses, dissertations, and scholarly materials."],
    ["Research Publications & Articles", "Scholarly articles and research reports from Haramaya University."],
    ["Theses and Dissertations", "Undergraduate research, master's theses, and doctoral dissertations."],
    ["Books and Book Chapters", "Books and chapters contributed by Haramaya University authors."],
    ["Conferences and Seminars", "Proceedings and materials from academic conferences and seminars."],
    ["Other Academic Resources", "Reports, datasets, and additional learning resources."]
  ];
  collections.forEach((item) => insertCollection.run(...item));

  const insertResource = db.prepare(`
    INSERT INTO resources
    (title, author, abstract, year, subject, department, type, language, collection_id, keywords, identifier, access_level)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const resources = [
    ["Sustainable Soil Management Practices for Smallholder Farmers", "Abebe Kebede", "An evidence-based study of soil conservation practices and their contribution to agricultural productivity.", 2024, "Agriculture", "College of Agriculture", "Article", "English", 2, "soil, agriculture, sustainability", "HUIR-2024-001", "Open"],
    ["Digital Learning Adoption in Ethiopian Higher Education", "Selam Tesfaye", "A study of learner, lecturer, and institutional factors influencing digital learning adoption.", 2023, "Education", "College of Education", "Thesis", "English", 3, "e-learning, education, technology", "HUIR-2023-014", "Open"],
    ["Community-Based Irrigation and Rural Livelihoods", "Mekonnen Alemu", "An examination of irrigation systems and their effects on rural household livelihoods.", 2022, "Agriculture", "College of Agriculture", "Conference Paper", "English", 5, "irrigation, livelihoods, communities", "HUIR-2022-032", "Open"],
    ["Financial Inclusion and Small Enterprises in Eastern Ethiopia", "Hana Mohammed", "A comparative analysis of financial access among small enterprises in the region.", 2021, "Business & Economics", "College of Business", "Article", "English", 2, "finance, enterprise, economics", "HUIR-2021-021", "Restricted"],
    ["Machine Learning for Crop Disease Detection", "Dawit Bekele", "A practical investigation of supervised learning methods for identifying crop diseases from image data.", 2024, "Computer Science", "College of Computing", "Research Paper", "English", 2, "machine learning, crops, AI", "HUIR-2024-018", "Open"],
    ["Strengthening Secondary School Science Laboratories", "Liya Desta", "Recommendations for improving laboratory teaching, safety, and resource management.", 2020, "Education", "College of Education", "Book Chapter", "English", 4, "science, laboratories, secondary education", "HUIR-2020-009", "Open"],
    ["Open Data Practices in University Research", "Samuel Girma", "A framework for organizing, documenting, and responsibly sharing university research datasets.", 2023, "Computer Science", "College of Computing", "Research Report", "English", 6, "open data, metadata, repositories", "HUIR-2023-041", "Open"]
  ];
  resources.forEach((item) => insertResource.run(...item));
}

function initializeCollectionHierarchy() {
  let root = db.prepare("SELECT id FROM collections WHERE name = ? ORDER BY id LIMIT 1").get(ROOT_COLLECTION_NAME);
  if (!root) {
    const result = db.prepare("INSERT INTO collections (name, description) VALUES (?, ?)").run(
      ROOT_COLLECTION_NAME,
      "Top-level category for the university's academic digital-library collections."
    );
    root = { id: result.lastInsertRowid };
  }

  const repository = db.prepare("SELECT id FROM collections WHERE name = ? ORDER BY id LIMIT 1").get(
    "Haramaya University Institutional Repository"
  );
  if (repository && repository.id !== root.id) {
    db.prepare("UPDATE collections SET parent_id = ? WHERE id = ? AND parent_id IS NULL").run(root.id, repository.id);
    for (const name of [
      "Research Publications & Articles",
      "Theses and Dissertations",
      "Books and Book Chapters",
      "Conferences and Seminars",
      "Other Academic Resources"
    ]) {
      db.prepare(`
        UPDATE collections SET parent_id = ?
        WHERE name = ? AND id <> ? AND parent_id IS NULL
      `).run(repository.id, name, root.id);
    }
  }
}

initializeCollectionHierarchy();

const userCount = db.prepare("SELECT COUNT(*) AS count FROM users").get().count;
if (!userCount) {
  const adminEmail = process.env.HUL_ADMIN_EMAIL?.trim();
  const adminPassword = process.env.HUL_ADMIN_PASSWORD;
  if (adminEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) && adminPassword?.length >= 12) {
    db.prepare("INSERT INTO users (name,email,password_hash,role) VALUES (?, ?, ?, ?)").run(
      "Library Administrator",
      adminEmail.toLowerCase(),
      hashPassword(adminPassword),
      "admin"
    );
  } else {
    console.warn("No administrator seeded. Configure HUL_ADMIN_EMAIL and HUL_ADMIN_PASSWORD (at least 12 characters) before first startup.");
  }
}

const sessions = new Map();

app.get("/api/stats", (req, res) => {
  res.json({
    resources: db.prepare("SELECT COUNT(*) AS count FROM resources").get().count,
    collections: db.prepare("SELECT COUNT(*) AS count FROM collections WHERE name <> ?").get(ROOT_COLLECTION_NAME).count,
    subjects: db.prepare("SELECT COUNT(DISTINCT subject) AS count FROM resources").get().count,
    authors: db.prepare("SELECT COUNT(DISTINCT author) AS count FROM resources").get().count
  });
});

function readCollections(includeRoot) {
  const rootFilter = includeRoot ? "" : "WHERE c.name <> ?";
  const query = `
    WITH RECURSIVE descendants(ancestor_id, descendant_id) AS (
      SELECT id, id FROM collections
      UNION ALL
      SELECT d.ancestor_id, child.id
      FROM descendants d JOIN collections child ON child.parent_id = d.descendant_id
    )
    SELECT c.*, parent.name AS parent_name,
      (SELECT COUNT(*) FROM collections child WHERE child.parent_id = c.id) AS child_count,
      COUNT(DISTINCT CASE WHEN r.collection_id = c.id THEN r.id END) AS resource_count,
      COUNT(DISTINCT r.id) AS total_resource_count
    FROM collections c
    LEFT JOIN collections parent ON parent.id = c.parent_id
    LEFT JOIN descendants d ON d.ancestor_id = c.id
    LEFT JOIN resources r ON r.collection_id = d.descendant_id
    ${rootFilter}
    GROUP BY c.id
    ORDER BY c.name
  `;
  return includeRoot
    ? db.prepare(query).all()
    : db.prepare(query).all(ROOT_COLLECTION_NAME);
}

app.get("/api/collections", (req, res) => {
  res.json(readCollections(false));
});

app.get("/api/collections/tree", (req, res) => {
  const rows = readCollections(true);
  const nodes = rows.map((row) => ({
    ...row,
    direct_resource_count: row.resource_count,
    resource_count: row.total_resource_count,
    children: []
  }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const roots = [];
  for (const node of nodes) {
    const parent = byId.get(node.parent_id);
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  res.json(roots);
});

app.get("/api/resources", (req, res) => {
  const { q = "", subject = "", author = "", department = "", type = "", year = "", collection = "", language = "", sort = "newest", page = "1", limit = "6" } = req.query;
  const clauses = [];
  const params = [];
  if (q) {
    clauses.push("(title LIKE ? OR author LIKE ? OR subject LIKE ? OR keywords LIKE ? OR abstract LIKE ?)");
    const term = `%${q}%`;
    params.push(term, term, term, term, term);
  }
  if (subject) { clauses.push("subject = ?"); params.push(subject); }
  if (author) { clauses.push("author LIKE ?"); params.push(`%${author}%`); }
  if (department) { clauses.push("department LIKE ?"); params.push(`%${department}%`); }
  if (type) { clauses.push("type = ?"); params.push(type); }
  if (year) { clauses.push("year = ?"); params.push(Number(year)); }
  if (collection) {
    clauses.push(`collection_id IN (
      WITH RECURSIVE branch(id) AS (
        SELECT id FROM collections WHERE id = ?
        UNION ALL
        SELECT child.id FROM collections child JOIN branch ON child.parent_id = branch.id
      )
      SELECT id FROM branch
    )`);
    params.push(Number(collection));
  }
  if (language) { clauses.push("language = ?"); params.push(language); }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const order = sort === "oldest" ? "year ASC" : sort === "title" ? "title ASC" : sort === "added" ? "created_at DESC, id DESC" : "year DESC, title ASC";
  const pageNumber = Math.max(1, Number(page));
  const pageSize = Math.max(1, Math.min(24, Number(limit)));
  const count = db.prepare(`SELECT COUNT(*) AS count FROM resources ${where}`).get(...params).count;
  const rows = db.prepare(`
    SELECT r.*, c.name AS collection_name, parent.name AS collection_parent_name, root.name AS collection_root_name
    FROM resources r JOIN collections c ON c.id = r.collection_id
    LEFT JOIN collections parent ON parent.id = c.parent_id
    LEFT JOIN collections root ON root.id = parent.parent_id
    ${where} ORDER BY ${order} LIMIT ? OFFSET ?
  `).all(...params, pageSize, (pageNumber - 1) * pageSize);
  res.json({ rows, total: count, page: pageNumber, pages: Math.ceil(count / pageSize) });
});

app.get("/api/resources/:id", (req, res) => {
  const row = db.prepare(`
    SELECT r.*, c.name AS collection_name, parent.name AS collection_parent_name, root.name AS collection_root_name
    FROM resources r JOIN collections c ON c.id = r.collection_id
    LEFT JOIN collections parent ON parent.id = c.parent_id
    LEFT JOIN collections root ON root.id = parent.parent_id
    WHERE r.id = ?
  `).get(req.params.id);
  if (!row) return res.status(404).json({ error: "Resource not found" });
  res.json(row);
});

app.post("/api/auth/login", (req, res) => {
  const { email = "", password = "" } = req.body;
  const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  if (!user.password_hash.startsWith("scrypt:")) {
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(password), user.id);
  }
  const token = crypto.randomBytes(24).toString("hex");
  const session = { id: user.id, name: user.name, role: user.role, email: user.email, language: user.language || "en", expiresAt: Date.now() + 8 * 60 * 60 * 1000 };
  sessions.set(token, session);
  res.json({ token, user: session });
});

function requireAdmin(req, res, next) {
  const token = req.headers.authorization?.replace("Bearer ", "");
  const session = sessions.get(token);
  if (session && session.expiresAt <= Date.now()) sessions.delete(token);
  const activeSession = sessions.get(token);
  if (!activeSession || activeSession.role !== "admin") return res.status(403).json({ error: "Administrator access required" });
  req.user = activeSession;
  next();
}

function requireSession(req, res, next) {
  const token = req.headers.authorization?.replace("Bearer ", "");
  const session = sessions.get(token);
  if (session && session.expiresAt <= Date.now()) sessions.delete(token);
  const activeSession = sessions.get(token);
  if (!activeSession) return res.status(401).json({ error: "Authentication required" });
  activeSession.expiresAt = Date.now() + 8 * 60 * 60 * 1000;
  req.user = activeSession;
  next();
}

function canAssignCollection(collectionId, existingCollectionId = null) {
  const collection = db.prepare(`
    SELECT c.id, EXISTS(SELECT 1 FROM collections child WHERE child.parent_id = c.id) AS has_children
    FROM collections c WHERE c.id = ?
  `).get(collectionId);
  return Boolean(collection && (!collection.has_children || collection.id === existingCollectionId));
}

app.post("/api/auth/logout", requireSession, (req, res) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  sessions.delete(token);
  res.json({ ok: true });
});

app.get("/api/auth/me", requireSession, (req, res) => {
  res.json({ user: req.user });
});

app.post("/api/auth/register", (req, res) => {
  const { name = "", email = "", password = "", language = "en" } = req.body;
  if (name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    return res.status(400).json({ error: "Name, valid email, and an 8-character password are required" });
  }
  try {
    const result = db.prepare("INSERT INTO users (name,email,password_hash,role,language) VALUES (?, ?, ?, 'student', ?)").run(
      name.trim(), email.trim().toLowerCase(), hashPassword(password),
      ["en","om","am"].includes(language) ? language : "en"
    );
    const token = crypto.randomBytes(24).toString("hex");
    const session = { id: result.lastInsertRowid, name: name.trim(), role: "student", email: email.trim().toLowerCase(), language: ["en","om","am"].includes(language) ? language : "en", expiresAt: Date.now() + 8 * 60 * 60 * 1000 };
    sessions.set(token, session);
    res.status(201).json({ token, user: session });
  } catch (error) {
    if (String(error).includes("UNIQUE")) return res.status(409).json({ error: "An account already exists with this email" });
    throw error;
  }
});

app.put("/api/account/preferences", requireSession, (req, res) => {
  const language = ["en","om","am"].includes(req.body.language) ? req.body.language : null;
  if (!language) return res.status(400).json({ error: "No valid preference supplied" });
  if (language) db.prepare("UPDATE users SET language = ? WHERE id = ?").run(language, req.user.id);
  req.user.language = language;
  res.json({ user: req.user });
});

app.post("/api/resources", requireAdmin, (req, res) => {
  const fields = ["title","author","abstract","year","subject","department","type","language","collection_id","keywords","identifier","access_level"];
  if (fields.some((field) => !req.body[field] && field !== "identifier")) return res.status(400).json({ error: "Missing required fields" });
  if (!canAssignCollection(Number(req.body.collection_id))) return res.status(400).json({ error: "Collection must be an assignable leaf category" });
  const result = db.prepare(`
    INSERT INTO resources (title,author,abstract,year,subject,department,type,language,collection_id,keywords,identifier,access_level,created_at)
    VALUES (@title,@author,@abstract,@year,@subject,@department,@type,@language,@collection_id,@keywords,@identifier,@access_level,datetime('now'))
  `).run({ ...req.body, identifier: req.body.identifier || null });
  res.status(201).json({ id: result.lastInsertRowid });
});

app.put("/api/resources/:id", requireAdmin, (req, res) => {
  const current = db.prepare("SELECT collection_id FROM resources WHERE id = ?").get(req.params.id);
  if (!current) return res.status(404).json({ error: "Resource not found" });
  if (!canAssignCollection(Number(req.body.collection_id), current.collection_id)) {
    return res.status(400).json({ error: "Collection must be an assignable leaf category" });
  }
  const result = db.prepare(`
    UPDATE resources SET title=@title, author=@author, abstract=@abstract, year=@year,
    subject=@subject, department=@department, type=@type, language=@language,
    collection_id=@collection_id, keywords=@keywords, identifier=@identifier, access_level=@access_level
    WHERE id=@id
  `).run({ ...req.body, id: Number(req.params.id), identifier: req.body.identifier || null });
  if (!result.changes) return res.status(404).json({ error: "Resource not found" });
  res.json({ ok: true });
});

app.delete("/api/resources/:id", requireAdmin, (req, res) => {
  const result = db.prepare("DELETE FROM resources WHERE id = ?").run(req.params.id);
  if (!result.changes) return res.status(404).json({ error: "Resource not found" });
  res.json({ ok: true });
});

app.post("/api/admin/users", requireAdmin, (req, res) => {
  const { name = "", email = "", password = "", role = "student" } = req.body;
  const normalizedEmail = String(email).trim().toLowerCase();
  if (String(name).trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || password.length < 8) {
    return res.status(400).json({ error: "Name, valid email, and an 8-character password are required" });
  }
  if (!["student", "staff", "researcher"].includes(role)) {
    return res.status(400).json({ error: "Choose a supported non-administrator account type" });
  }
  try {
    const result = db.prepare("INSERT INTO users (name,email,password_hash,role) VALUES (?, ?, ?, ?)").run(
      String(name).trim(), normalizedEmail, hashPassword(password), role
    );
    res.status(201).json({ id: result.lastInsertRowid });
  } catch (error) {
    if (String(error).includes("UNIQUE")) return res.status(409).json({ error: "An account already exists with this email" });
    throw error;
  }
});

app.get("/api/admin/users", requireAdmin, (req, res) => {
  res.json(db.prepare("SELECT id,name,email,role FROM users ORDER BY name").all());
});

app.get("/api/account/library", requireSession, (req, res) => {
  const resourceQuery = (sourceTable, orderBy) => db.prepare(`
    SELECT r.*, c.name AS collection_name, parent.name AS collection_parent_name, root.name AS collection_root_name,
      saved.created_at AS saved_at, viewed.viewed_at AS viewed_at
    FROM ${sourceTable} entry
    JOIN resources r ON r.id = entry.resource_id
    JOIN collections c ON c.id = r.collection_id
    LEFT JOIN collections parent ON parent.id = c.parent_id
    LEFT JOIN collections root ON root.id = parent.parent_id
    LEFT JOIN bookmarks saved ON saved.user_id = entry.user_id AND saved.resource_id = r.id
    LEFT JOIN recent_views viewed ON viewed.user_id = entry.user_id AND viewed.resource_id = r.id
    WHERE entry.user_id = ?
    ORDER BY ${orderBy}
    LIMIT 12
  `);
  res.json({
    bookmarks: resourceQuery("bookmarks", "entry.created_at DESC").all(req.user.id),
    recently_viewed: resourceQuery("recent_views", "entry.viewed_at DESC").all(req.user.id)
  });
});

app.put("/api/account/bookmarks/:resourceId", requireSession, (req, res) => {
  const resource = db.prepare("SELECT id FROM resources WHERE id = ?").get(req.params.resourceId);
  if (!resource) return res.status(404).json({ error: "Resource not found" });
  db.prepare("INSERT OR IGNORE INTO bookmarks (user_id, resource_id) VALUES (?, ?)").run(req.user.id, resource.id);
  res.status(204).end();
});

app.delete("/api/account/bookmarks/:resourceId", requireSession, (req, res) => {
  db.prepare("DELETE FROM bookmarks WHERE user_id = ? AND resource_id = ?").run(req.user.id, req.params.resourceId);
  res.status(204).end();
});

app.post("/api/account/recent/:resourceId", requireSession, (req, res) => {
  const resource = db.prepare("SELECT id FROM resources WHERE id = ?").get(req.params.resourceId);
  if (!resource) return res.status(404).json({ error: "Resource not found" });
  db.prepare(`
    INSERT INTO recent_views (user_id, resource_id, viewed_at) VALUES (?, ?, datetime('now'))
    ON CONFLICT(user_id, resource_id) DO UPDATE SET viewed_at = datetime('now')
  `).run(req.user.id, resource.id);
  db.prepare(`
    DELETE FROM recent_views WHERE user_id = ? AND resource_id NOT IN (
      SELECT resource_id FROM recent_views WHERE user_id = ? ORDER BY viewed_at DESC LIMIT 12
    )
  `).run(req.user.id, req.user.id);
  res.status(204).end();
});

app.post("/api/admin/collections", requireAdmin, (req, res) => {
  const name = String(req.body.name || "").trim();
  const description = String(req.body.description || "").trim();
  const parentId = req.body.parent_id ? Number(req.body.parent_id) : null;
  if (!name || !description) return res.status(400).json({ error: "Collection name and description are required" });
  if (parentId && !db.prepare("SELECT id FROM collections WHERE id = ?").get(parentId)) {
    return res.status(400).json({ error: "Choose an existing parent collection" });
  }
  const result = db.prepare("INSERT INTO collections (name, description, parent_id) VALUES (?, ?, ?)").run(name, description, parentId);
  res.status(201).json({ id: result.lastInsertRowid });
});

app.put("/api/admin/collections/:id", requireAdmin, (req, res) => {
  const collectionId = Number(req.params.id);
  const current = db.prepare("SELECT id, name FROM collections WHERE id = ?").get(collectionId);
  if (!current) return res.status(404).json({ error: "Collection not found" });
  if (current.name === ROOT_COLLECTION_NAME) return res.status(400).json({ error: "The library root collection cannot be edited" });

  const name = String(req.body.name || "").trim();
  const description = String(req.body.description || "").trim();
  const parentId = req.body.parent_id ? Number(req.body.parent_id) : null;
  if (!name || !description) return res.status(400).json({ error: "Collection name and description are required" });
  if (parentId) {
    const invalidParent = db.prepare(`
      WITH RECURSIVE descendants(id) AS (
        SELECT id FROM collections WHERE id = ?
        UNION ALL
        SELECT child.id FROM collections child JOIN descendants d ON child.parent_id = d.id
      )
      SELECT id FROM collections WHERE id = ? AND id IN (SELECT id FROM descendants)
    `).get(collectionId, parentId);
    if (!db.prepare("SELECT id FROM collections WHERE id = ?").get(parentId)) {
      return res.status(400).json({ error: "Choose an existing parent collection" });
    }
    if (invalidParent) return res.status(400).json({ error: "A collection cannot be placed inside its own branch" });
  }

  db.prepare("UPDATE collections SET name = ?, description = ?, parent_id = ? WHERE id = ?").run(name, description, parentId, collectionId);
  res.json({ ok: true });
});

app.delete("/api/admin/collections/:id", requireAdmin, (req, res) => {
  const collection = db.prepare(`
    SELECT c.id, c.name,
      EXISTS(SELECT 1 FROM collections child WHERE child.parent_id = c.id) AS has_children,
      EXISTS(SELECT 1 FROM resources r WHERE r.collection_id = c.id) AS has_resources
    FROM collections c WHERE c.id = ?
  `).get(req.params.id);
  if (!collection) return res.status(404).json({ error: "Collection not found" });
  if (collection.name === ROOT_COLLECTION_NAME) return res.status(400).json({ error: "The library root collection cannot be deleted" });
  if (collection.has_children || collection.has_resources) {
    return res.status(409).json({ error: "A collection must have no children or resources before deletion" });
  }
  db.prepare("DELETE FROM collections WHERE id = ?").run(collection.id);
  res.status(204).end();
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Haramaya University Digital Library running at http://localhost:${port}`));
