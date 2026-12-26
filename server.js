const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");

const app = express();
const db = new DatabaseSync("digital-library.sqlite");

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
    language TEXT NOT NULL DEFAULT 'en',
    theme TEXT NOT NULL DEFAULT 'system'
  );
  CREATE TABLE IF NOT EXISTS collections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT NOT NULL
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
    FOREIGN KEY(collection_id) REFERENCES collections(id)
  );
`);

try { db.exec("ALTER TABLE users ADD COLUMN language TEXT NOT NULL DEFAULT 'en'"); } catch {}
try { db.exec("ALTER TABLE users ADD COLUMN theme TEXT NOT NULL DEFAULT 'system'"); } catch {}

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

const userCount = db.prepare("SELECT COUNT(*) AS count FROM users").get().count;
if (!userCount) {
  db.prepare("INSERT INTO users (name,email,password_hash,role) VALUES (?, ?, ?, ?)").run(
    "Library Administrator",
    "admin@haramaya.edu.et",
    hashPassword("admin123"),
    "admin"
  );
}

const sessions = new Map();

app.get("/api/stats", (req, res) => {
  res.json({
    resources: db.prepare("SELECT COUNT(*) AS count FROM resources").get().count,
    collections: db.prepare("SELECT COUNT(*) AS count FROM collections").get().count,
    subjects: db.prepare("SELECT COUNT(DISTINCT subject) AS count FROM resources").get().count,
    authors: db.prepare("SELECT COUNT(DISTINCT author) AS count FROM resources").get().count
  });
});

app.get("/api/collections", (req, res) => {
  const rows = db.prepare(`
    SELECT c.*, COUNT(r.id) AS resource_count
    FROM collections c LEFT JOIN resources r ON r.collection_id = c.id
    GROUP BY c.id ORDER BY c.name
  `).all();
  res.json(rows);
});

app.get("/api/resources", (req, res) => {
  const { q = "", subject = "", author = "", department = "", type = "", year = "", collection = "", sort = "newest", page = "1", limit = "6" } = req.query;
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
  if (collection) { clauses.push("collection_id = ?"); params.push(Number(collection)); }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const order = sort === "oldest" ? "year ASC" : sort === "title" ? "title ASC" : "year DESC, title ASC";
  const pageNumber = Math.max(1, Number(page));
  const pageSize = Math.max(1, Math.min(24, Number(limit)));
  const count = db.prepare(`SELECT COUNT(*) AS count FROM resources ${where}`).get(...params).count;
  const rows = db.prepare(`
    SELECT r.*, c.name AS collection_name
    FROM resources r JOIN collections c ON c.id = r.collection_id
    ${where} ORDER BY ${order} LIMIT ? OFFSET ?
  `).all(...params, pageSize, (pageNumber - 1) * pageSize);
  res.json({ rows, total: count, page: pageNumber, pages: Math.ceil(count / pageSize) });
});

app.get("/api/resources/:id", (req, res) => {
  const row = db.prepare(`
    SELECT r.*, c.name AS collection_name
    FROM resources r JOIN collections c ON c.id = r.collection_id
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
  const session = { id: user.id, name: user.name, role: user.role, email: user.email, language: user.language || "en", theme: user.theme || "system", expiresAt: Date.now() + 8 * 60 * 60 * 1000 };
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

app.post("/api/auth/logout", requireSession, (req, res) => {
  const token = req.headers.authorization?.replace("Bearer ", "");
  sessions.delete(token);
  res.json({ ok: true });
});

app.get("/api/auth/me", requireSession, (req, res) => {
  res.json({ user: req.user });
});

app.post("/api/auth/register", (req, res) => {
  const { name = "", email = "", password = "", language = "en", theme = "system" } = req.body;
  if (name.trim().length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    return res.status(400).json({ error: "Name, valid email, and an 8-character password are required" });
  }
  try {
    const result = db.prepare("INSERT INTO users (name,email,password_hash,role,language,theme) VALUES (?, ?, ?, 'student', ?, ?)").run(
      name.trim(), email.trim().toLowerCase(), hashPassword(password),
      ["en","om","am"].includes(language) ? language : "en",
      ["light","dark","system"].includes(theme) ? theme : "system"
    );
    const token = crypto.randomBytes(24).toString("hex");
    const session = { id: result.lastInsertRowid, name: name.trim(), role: "student", email: email.trim().toLowerCase(), language: language || "en", theme: theme || "system", expiresAt: Date.now() + 8 * 60 * 60 * 1000 };
    sessions.set(token, session);
    res.status(201).json({ token, user: session });
  } catch (error) {
    if (String(error).includes("UNIQUE")) return res.status(409).json({ error: "An account already exists with this email" });
    throw error;
  }
});

app.put("/api/account/preferences", requireSession, (req, res) => {
  const language = ["en","om","am"].includes(req.body.language) ? req.body.language : null;
  const theme = ["light","dark","system"].includes(req.body.theme) ? req.body.theme : null;
  if (!language && !theme) return res.status(400).json({ error: "No valid preference supplied" });
  if (language) db.prepare("UPDATE users SET language = ? WHERE id = ?").run(language, req.user.id);
  if (theme) db.prepare("UPDATE users SET theme = ? WHERE id = ?").run(theme, req.user.id);
  if (language) req.user.language = language;
  if (theme) req.user.theme = theme;
  res.json({ user: req.user });
});

app.post("/api/resources", requireAdmin, (req, res) => {
  const fields = ["title","author","abstract","year","subject","department","type","language","collection_id","keywords","identifier","access_level"];
  if (fields.some((field) => !req.body[field] && field !== "identifier")) return res.status(400).json({ error: "Missing required fields" });
  const result = db.prepare(`
    INSERT INTO resources (title,author,abstract,year,subject,department,type,language,collection_id,keywords,identifier,access_level)
    VALUES (@title,@author,@abstract,@year,@subject,@department,@type,@language,@collection_id,@keywords,@identifier,@access_level)
  `).run({ ...req.body, identifier: req.body.identifier || null });
  res.status(201).json({ id: result.lastInsertRowid });
});

app.put("/api/resources/:id", requireAdmin, (req, res) => {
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

app.get("/api/admin/users", requireAdmin, (req, res) => {
  res.json(db.prepare("SELECT id,name,email,role FROM users ORDER BY name").all());
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Haramaya University Digital Library running at http://localhost:${port}`));
