const express = require("express");
const path = require("node:path");
const crypto = require("node:crypto");
const { query, closePool } = require("./db");

const app = express();
const ROOT_COLLECTION_NAME = "Haramaya University Digital Library";
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "public")));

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

function hashSessionToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function parsePositiveInt(value) {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) return value;
  const str = String(value ?? "").trim();
  if (!/^\d+$/.test(str)) return null;
  const num = Number(str);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

async function createSession(user) {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(token);
  const expiresAtDate = new Date(Date.now() + SESSION_DURATION_MS);

  // Opportunistically purge expired sessions without background timers.
  await query("DELETE FROM sessions WHERE expires_at <= NOW()");
  await query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
    [tokenHash, user.id, expiresAtDate.toISOString()]
  );

  const sessionUser = {
    id: Number(user.id),
    name: user.name,
    role: user.role,
    email: user.email,
    language: user.language || "en",
    expiresAt: expiresAtDate.getTime()
  };

  return { token, user: sessionUser };
}

async function loadActiveSession(token) {
  if (!token) return null;
  const tokenHash = hashSessionToken(token);
  const result = await query(
    `SELECT u.id, u.name, u.email, u.role, u.language, s.expires_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1`,
    [tokenHash]
  );
  const row = result.rows[0];
  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash]);
    return null;
  }
  return { row, tokenHash };
}

async function requireAdmin(req, res, next) {
  try {
    const token = extractBearerToken(req);
    const active = await loadActiveSession(token);
    if (!active || active.row.role !== "admin") {
      return res.status(403).json({ error: "Administrator access required" });
    }
    req.user = {
      id: Number(active.row.id),
      name: active.row.name,
      role: active.row.role,
      email: active.row.email,
      language: active.row.language || "en",
      expiresAt: new Date(active.row.expires_at).getTime()
    };
    req.sessionTokenHash = active.tokenHash;
    next();
  } catch (error) {
    next(error);
  }
}

async function requireSession(req, res, next) {
  try {
    const token = extractBearerToken(req);
    const active = await loadActiveSession(token);
    if (!active) {
      return res.status(401).json({ error: "Authentication required" });
    }
    const refreshedExpiry = new Date(Date.now() + SESSION_DURATION_MS);
    await query("UPDATE sessions SET expires_at = $1 WHERE token_hash = $2", [
      refreshedExpiry.toISOString(),
      active.tokenHash
    ]);
    req.user = {
      id: Number(active.row.id),
      name: active.row.name,
      role: active.row.role,
      email: active.row.email,
      language: active.row.language || "en",
      expiresAt: refreshedExpiry.getTime()
    };
    req.sessionTokenHash = active.tokenHash;
    next();
  } catch (error) {
    next(error);
  }
}

async function canAssignCollection(collectionId, existingCollectionId = null) {
  const id = parsePositiveInt(collectionId);
  if (!id) return false;
  const result = await query(
    `SELECT c.id,
       EXISTS(SELECT 1 FROM collections child WHERE child.parent_id = c.id) AS has_children
     FROM collections c
     WHERE c.id = $1`,
    [id]
  );
  const collection = result.rows[0];
  return Boolean(collection && (!collection.has_children || Number(collection.id) === Number(existingCollectionId)));
}

app.get("/api/stats", async (req, res) => {
  const [resourcesRes, collectionsRes, subjectsRes, authorsRes] = await Promise.all([
    query("SELECT COUNT(*)::int AS count FROM resources"),
    query("SELECT COUNT(*)::int AS count FROM collections WHERE name <> $1", [ROOT_COLLECTION_NAME]),
    query("SELECT COUNT(DISTINCT subject)::int AS count FROM resources"),
    query("SELECT COUNT(DISTINCT author)::int AS count FROM resources")
  ]);

  res.json({
    resources: resourcesRes.rows[0].count,
    collections: collectionsRes.rows[0].count,
    subjects: subjectsRes.rows[0].count,
    authors: authorsRes.rows[0].count
  });
});

async function readCollections(includeRoot) {
  const rootFilter = includeRoot ? "" : "WHERE c.name <> $1";
  const text = `
    WITH RECURSIVE descendants(ancestor_id, descendant_id) AS (
      SELECT id, id FROM collections
      UNION ALL
      SELECT d.ancestor_id, child.id
      FROM descendants d
      JOIN collections child ON child.parent_id = d.descendant_id
    )
    SELECT c.id, c.name, c.description, c.parent_id,
      parent.name AS parent_name,
      (SELECT COUNT(*)::int FROM collections child WHERE child.parent_id = c.id) AS child_count,
      COUNT(DISTINCT CASE WHEN r.collection_id = c.id THEN r.id END)::int AS resource_count,
      COUNT(DISTINCT r.id)::int AS total_resource_count
    FROM collections c
    LEFT JOIN collections parent ON parent.id = c.parent_id
    LEFT JOIN descendants d ON d.ancestor_id = c.id
    LEFT JOIN resources r ON r.collection_id = d.descendant_id
    ${rootFilter}
    GROUP BY c.id, parent.name
    ORDER BY c.name
  `;
  const result = includeRoot ? await query(text) : await query(text, [ROOT_COLLECTION_NAME]);
  return result.rows.map((row) => ({
    ...row,
    id: Number(row.id),
    parent_id: row.parent_id === null ? null : Number(row.parent_id),
    child_count: Number(row.child_count),
    resource_count: Number(row.resource_count),
    total_resource_count: Number(row.total_resource_count)
  }));
}

app.get("/api/collections", async (req, res) => {
  res.json(await readCollections(false));
});

app.get("/api/collections/tree", async (req, res) => {
  const rows = await readCollections(true);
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

app.get("/api/resources", async (req, res) => {
  const {
    q = "",
    subject = "",
    author = "",
    department = "",
    type = "",
    year = "",
    collection = "",
    language = "",
    sort = "newest",
    page = "1",
    limit = "6"
  } = req.query;

  const clauses = [];
  const params = [];
  const addParam = (value) => {
    params.push(value);
    return `$${params.length}`;
  };

  if (q) {
    const p = addParam(`%${q}%`);
    clauses.push(`(r.title ILIKE ${p} OR r.author ILIKE ${p} OR r.subject ILIKE ${p} OR r.keywords ILIKE ${p} OR r.abstract ILIKE ${p})`);
  }
  if (subject) clauses.push(`r.subject = ${addParam(subject)}`);
  if (author) clauses.push(`r.author ILIKE ${addParam(`%${author}%`)}`);
  if (department) clauses.push(`r.department ILIKE ${addParam(`%${department}%`)}`);
  if (type) clauses.push(`r.type = ${addParam(type)}`);
  if (year) {
    const numericYear = parsePositiveInt(year);
    if (!numericYear) {
      return res.json({ rows: [], total: 0, page: 1, pages: 0 });
    }
    clauses.push(`r.year = ${addParam(numericYear)}`);
  }
  if (collection) {
    const collectionId = parsePositiveInt(collection);
    if (!collectionId) {
      return res.json({ rows: [], total: 0, page: 1, pages: 0 });
    }
    const p = addParam(collectionId);
    clauses.push(`r.collection_id IN (
      WITH RECURSIVE branch(id) AS (
        SELECT id FROM collections WHERE id = ${p}
        UNION ALL
        SELECT child.id FROM collections child JOIN branch ON child.parent_id = branch.id
      )
      SELECT id FROM branch
    )`);
  }
  if (language) clauses.push(`r.language = ${addParam(language)}`);

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const order = sort === "oldest"
    ? "r.year ASC, r.title ASC"
    : sort === "title"
      ? "r.title ASC"
      : sort === "added"
        ? "r.created_at DESC, r.id DESC"
        : "r.year DESC, r.title ASC";

  const pageNumber = Math.max(1, Number(page) || 1);
  const pageSize = Math.max(1, Math.min(24, Number(limit) || 6));

  const countResult = await query(`SELECT COUNT(*)::int AS count FROM resources r ${where}`, params);
  const total = countResult.rows[0].count;

  const limitParam = `$${params.length + 1}`;
  const offsetParam = `$${params.length + 2}`;
  const rowsResult = await query(
    `SELECT r.*, c.name AS collection_name, parent.name AS collection_parent_name, root.name AS collection_root_name
     FROM resources r
     JOIN collections c ON c.id = r.collection_id
     LEFT JOIN collections parent ON parent.id = c.parent_id
     LEFT JOIN collections root ON root.id = parent.parent_id
     ${where}
     ORDER BY ${order}
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    [...params, pageSize, (pageNumber - 1) * pageSize]
  );

  res.json({
    rows: rowsResult.rows,
    total,
    page: pageNumber,
    pages: Math.ceil(total / pageSize)
  });
});

app.get("/api/resources/:id", async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(404).json({ error: "Resource not found" });

  const result = await query(
    `SELECT r.*, c.name AS collection_name, parent.name AS collection_parent_name, root.name AS collection_root_name
     FROM resources r
     JOIN collections c ON c.id = r.collection_id
     LEFT JOIN collections parent ON parent.id = c.parent_id
     LEFT JOIN collections root ON root.id = parent.parent_id
     WHERE r.id = $1`,
    [id]
  );
  const row = result.rows[0];
  if (!row) return res.status(404).json({ error: "Resource not found" });
  res.json(row);
});

app.post("/api/auth/login", async (req, res) => {
  const { email = "", password = "" } = req.body || {};
  const normalizedEmail = String(email).trim().toLowerCase();
  const result = await query("SELECT * FROM users WHERE LOWER(email) = $1", [normalizedEmail]);
  const user = result.rows[0];
  if (!user || !verifyPassword(String(password), user.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password" });
  }
  if (!user.password_hash.startsWith("scrypt:")) {
    await query("UPDATE users SET password_hash = $1 WHERE id = $2", [hashPassword(String(password)), user.id]);
  }
  const session = await createSession(user);
  res.json(session);
});

app.post("/api/auth/logout", requireSession, async (req, res) => {
  await query("DELETE FROM sessions WHERE token_hash = $1", [req.sessionTokenHash]);
  res.json({ ok: true });
});

app.get("/api/auth/me", requireSession, (req, res) => {
  res.json({ user: req.user });
});

app.post("/api/auth/register", async (req, res) => {
  const { name = "", email = "", password = "", language = "en" } = req.body || {};
  const trimmedName = String(name).trim();
  const normalizedEmail = String(email).trim().toLowerCase();
  const selectedLanguage = ["en", "om", "am"].includes(language) ? language : "en";

  if (trimmedName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || String(password).length < 8) {
    return res.status(400).json({ error: "Name, valid email, and an 8-character password are required" });
  }

  try {
    const result = await query(
      `INSERT INTO users (name, email, password_hash, role, language)
       VALUES ($1, $2, $3, 'student', $4)
       RETURNING id, name, email, role, language`,
      [trimmedName, normalizedEmail, hashPassword(String(password)), selectedLanguage]
    );
    const session = await createSession(result.rows[0]);
    res.status(201).json(session);
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "An account already exists with this email" });
    }
    throw error;
  }
});

app.put("/api/account/preferences", requireSession, async (req, res) => {
  const language = ["en", "om", "am"].includes(req.body?.language) ? req.body.language : null;
  if (!language) return res.status(400).json({ error: "No valid preference supplied" });
  await query("UPDATE users SET language = $1 WHERE id = $2", [language, req.user.id]);
  req.user.language = language;
  res.json({ user: req.user });
});

app.post("/api/resources", requireAdmin, async (req, res) => {
  const fields = ["title", "author", "abstract", "year", "subject", "department", "type", "language", "collection_id", "keywords", "identifier", "access_level"];
  if (fields.some((field) => !req.body?.[field] && field !== "identifier")) {
    return res.status(400).json({ error: "Missing required fields" });
  }
  const collectionId = parsePositiveInt(req.body.collection_id);
  if (!(await canAssignCollection(collectionId))) {
    return res.status(400).json({ error: "Collection must be an assignable leaf category" });
  }
  const result = await query(
    `INSERT INTO resources
      (title, author, abstract, year, subject, department, type, language, collection_id, keywords, identifier, access_level, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW())
     RETURNING id`,
    [
      req.body.title,
      req.body.author,
      req.body.abstract,
      Number(req.body.year),
      req.body.subject,
      req.body.department,
      req.body.type,
      req.body.language,
      collectionId,
      req.body.keywords,
      req.body.identifier || null,
      req.body.access_level
    ]
  );
  res.status(201).json({ id: Number(result.rows[0].id) });
});

app.put("/api/resources/:id", requireAdmin, async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(404).json({ error: "Resource not found" });

  const currentRes = await query("SELECT collection_id FROM resources WHERE id = $1", [id]);
  const current = currentRes.rows[0];
  if (!current) return res.status(404).json({ error: "Resource not found" });

  const collectionId = parsePositiveInt(req.body?.collection_id);
  if (!(await canAssignCollection(collectionId, current.collection_id))) {
    return res.status(400).json({ error: "Collection must be an assignable leaf category" });
  }

  const result = await query(
    `UPDATE resources
     SET title=$1, author=$2, abstract=$3, year=$4, subject=$5, department=$6,
         type=$7, language=$8, collection_id=$9, keywords=$10, identifier=$11, access_level=$12
     WHERE id=$13`,
    [
      req.body.title,
      req.body.author,
      req.body.abstract,
      Number(req.body.year),
      req.body.subject,
      req.body.department,
      req.body.type,
      req.body.language,
      collectionId,
      req.body.keywords,
      req.body.identifier || null,
      req.body.access_level,
      id
    ]
  );
  if (!result.rowCount) return res.status(404).json({ error: "Resource not found" });
  res.json({ ok: true });
});

app.delete("/api/resources/:id", requireAdmin, async (req, res) => {
  const id = parsePositiveInt(req.params.id);
  if (!id) return res.status(404).json({ error: "Resource not found" });

  const result = await query("DELETE FROM resources WHERE id = $1", [id]);
  if (!result.rowCount) return res.status(404).json({ error: "Resource not found" });
  res.json({ ok: true });
});

app.post("/api/admin/users", requireAdmin, async (req, res) => {
  const { name = "", email = "", password = "", role = "student" } = req.body || {};
  const trimmedName = String(name).trim();
  const normalizedEmail = String(email).trim().toLowerCase();

  if (trimmedName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || String(password).length < 8) {
    return res.status(400).json({ error: "Name, valid email, and an 8-character password are required" });
  }
  if (!["student", "staff", "researcher"].includes(role)) {
    return res.status(400).json({ error: "Choose a supported non-administrator account type" });
  }

  try {
    const result = await query(
      "INSERT INTO users (name, email, password_hash, role, language) VALUES ($1, $2, $3, $4, 'en') RETURNING id",
      [trimmedName, normalizedEmail, hashPassword(String(password)), role]
    );
    res.status(201).json({ id: Number(result.rows[0].id) });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "An account already exists with this email" });
    }
    throw error;
  }
});

app.get("/api/admin/users", requireAdmin, async (req, res) => {
  const result = await query("SELECT id, name, email, role FROM users ORDER BY name");
  res.json(result.rows);
});

app.get("/api/account/library", requireSession, async (req, res) => {
  const runListQuery = async (sourceTable, orderBy) => {
    const result = await query(
      `SELECT r.*, c.name AS collection_name, parent.name AS collection_parent_name, root.name AS collection_root_name,
         saved.created_at AS saved_at, viewed.viewed_at AS viewed_at
       FROM ${sourceTable} entry
       JOIN resources r ON r.id = entry.resource_id
       JOIN collections c ON c.id = r.collection_id
       LEFT JOIN collections parent ON parent.id = c.parent_id
       LEFT JOIN collections root ON root.id = parent.parent_id
       LEFT JOIN bookmarks saved ON saved.user_id = entry.user_id AND saved.resource_id = r.id
       LEFT JOIN recent_views viewed ON viewed.user_id = entry.user_id AND viewed.resource_id = r.id
       WHERE entry.user_id = $1
       ORDER BY ${orderBy}
       LIMIT 12`,
      [req.user.id]
    );
    return result.rows;
  };

  const [bookmarks, recently_viewed] = await Promise.all([
    runListQuery("bookmarks", "entry.created_at DESC"),
    runListQuery("recent_views", "entry.viewed_at DESC")
  ]);

  res.json({ bookmarks, recently_viewed });
});

app.put("/api/account/bookmarks/:resourceId", requireSession, async (req, res) => {
  const resourceId = parsePositiveInt(req.params.resourceId);
  if (!resourceId) return res.status(404).json({ error: "Resource not found" });

  const exists = await query("SELECT id FROM resources WHERE id = $1", [resourceId]);
  if (!exists.rows[0]) return res.status(404).json({ error: "Resource not found" });

  await query(
    "INSERT INTO bookmarks (user_id, resource_id) VALUES ($1, $2) ON CONFLICT (user_id, resource_id) DO NOTHING",
    [req.user.id, resourceId]
  );
  res.status(204).end();
});

app.delete("/api/account/bookmarks/:resourceId", requireSession, async (req, res) => {
  const resourceId = parsePositiveInt(req.params.resourceId);
  if (!resourceId) return res.status(204).end();

  await query("DELETE FROM bookmarks WHERE user_id = $1 AND resource_id = $2", [req.user.id, resourceId]);
  res.status(204).end();
});

app.post("/api/account/recent/:resourceId", requireSession, async (req, res) => {
  const resourceId = parsePositiveInt(req.params.resourceId);
  if (!resourceId) return res.status(404).json({ error: "Resource not found" });

  const exists = await query("SELECT id FROM resources WHERE id = $1", [resourceId]);
  if (!exists.rows[0]) return res.status(404).json({ error: "Resource not found" });

  await query(
    `INSERT INTO recent_views (user_id, resource_id, viewed_at)
     VALUES ($1, $2, NOW())
     ON CONFLICT (user_id, resource_id) DO UPDATE SET viewed_at = NOW()`,
    [req.user.id, resourceId]
  );
  await query(
    `DELETE FROM recent_views
     WHERE user_id = $1
       AND resource_id NOT IN (
         SELECT resource_id FROM recent_views
         WHERE user_id = $1
         ORDER BY viewed_at DESC
         LIMIT 12
       )`,
    [req.user.id]
  );
  res.status(204).end();
});

app.post("/api/admin/collections", requireAdmin, async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const description = String(req.body?.description || "").trim();
  const parentId = req.body?.parent_id ? parsePositiveInt(req.body.parent_id) : null;

  if (!name || !description) return res.status(400).json({ error: "Collection name and description are required" });
  if (req.body?.parent_id && !parentId) {
    return res.status(400).json({ error: "Choose an existing parent collection" });
  }
  if (parentId) {
    const parent = await query("SELECT id FROM collections WHERE id = $1", [parentId]);
    if (!parent.rows[0]) return res.status(400).json({ error: "Choose an existing parent collection" });
  }

  const result = await query(
    "INSERT INTO collections (name, description, parent_id) VALUES ($1, $2, $3) RETURNING id",
    [name, description, parentId]
  );
  res.status(201).json({ id: Number(result.rows[0].id) });
});

app.put("/api/admin/collections/:id", requireAdmin, async (req, res) => {
  const collectionId = parsePositiveInt(req.params.id);
  if (!collectionId) return res.status(404).json({ error: "Collection not found" });

  const currentRes = await query("SELECT id, name FROM collections WHERE id = $1", [collectionId]);
  const current = currentRes.rows[0];
  if (!current) return res.status(404).json({ error: "Collection not found" });
  if (current.name === ROOT_COLLECTION_NAME) {
    return res.status(400).json({ error: "The library root collection cannot be edited" });
  }

  const name = String(req.body?.name || "").trim();
  const description = String(req.body?.description || "").trim();
  const parentId = req.body?.parent_id ? parsePositiveInt(req.body.parent_id) : null;

  if (!name || !description) return res.status(400).json({ error: "Collection name and description are required" });
  if (req.body?.parent_id && !parentId) {
    return res.status(400).json({ error: "Choose an existing parent collection" });
  }
  if (parentId) {
    const parentExists = await query("SELECT id FROM collections WHERE id = $1", [parentId]);
    if (!parentExists.rows[0]) return res.status(400).json({ error: "Choose an existing parent collection" });

    const invalidParent = await query(
      `WITH RECURSIVE descendants(id) AS (
         SELECT id FROM collections WHERE id = $1
         UNION ALL
         SELECT child.id FROM collections child JOIN descendants d ON child.parent_id = d.id
       )
       SELECT id FROM collections WHERE id = $2 AND id IN (SELECT id FROM descendants)`,
      [collectionId, parentId]
    );
    if (invalidParent.rows[0]) {
      return res.status(400).json({ error: "A collection cannot be placed inside its own branch" });
    }
  }

  await query(
    "UPDATE collections SET name = $1, description = $2, parent_id = $3 WHERE id = $4",
    [name, description, parentId, collectionId]
  );
  res.json({ ok: true });
});

app.delete("/api/admin/collections/:id", requireAdmin, async (req, res) => {
  const collectionId = parsePositiveInt(req.params.id);
  if (!collectionId) return res.status(404).json({ error: "Collection not found" });

  const result = await query(
    `SELECT c.id, c.name,
       EXISTS(SELECT 1 FROM collections child WHERE child.parent_id = c.id) AS has_children,
       EXISTS(SELECT 1 FROM resources r WHERE r.collection_id = c.id) AS has_resources
     FROM collections c
     WHERE c.id = $1`,
    [collectionId]
  );
  const collection = result.rows[0];
  if (!collection) return res.status(404).json({ error: "Collection not found" });
  if (collection.name === ROOT_COLLECTION_NAME) {
    return res.status(400).json({ error: "The library root collection cannot be deleted" });
  }
  if (collection.has_children || collection.has_resources) {
    return res.status(409).json({ error: "A collection must have no children or resources before deletion" });
  }
  await query("DELETE FROM collections WHERE id = $1", [collection.id]);
  res.status(204).end();
});

app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ error: "API endpoint not found" });
  }
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.use((error, req, res, next) => {
  console.error("Unhandled server error:", error.code || error.message);
  if (res.headersSent) return next(error);
  res.status(500).json({ error: "Internal server error" });
});

if (require.main === module) {
  const port = process.env.PORT || 3000;
  const server = app.listen(port, () => {
    console.log(`Haramaya University Digital Library running at http://localhost:${port}`);
  });

  const shutdown = () => {
    server.close(async () => {
      await closePool();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

module.exports = app;
