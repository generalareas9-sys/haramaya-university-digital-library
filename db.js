const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

function loadLocalEnv() {
  const envPath = path.join(__dirname, ".env");
  if (!fs.existsSync(envPath)) return;
  if (typeof process.loadEnvFile === "function") {
    try {
      process.loadEnvFile(envPath);
      return;
    } catch {
      // Fall back to no-op if the runtime cannot parse the file directly.
    }
  }
}

loadLocalEnv();

function resolveSslConfig(connectionString) {
  if (!connectionString) return undefined;
  const pgSslMode = (process.env.PGSSLMODE || "").toLowerCase();
  if (pgSslMode === "disable") return false;
  try {
    const parsed = new URL(connectionString);
    const sslMode = (parsed.searchParams.get("sslmode") || "").toLowerCase();
    if (sslMode === "disable") return false;
    const hostname = parsed.hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") {
      return false;
    }
    if (sslMode === "require" || sslMode === "verify-ca" || sslMode === "verify-full") {
      return {
        rejectUnauthorized: sslMode === "verify-full",
        servername: parsed.hostname
      };
    }
    // Supabase and most managed PostgreSQL providers require TLS with SNI.
    return {
      rejectUnauthorized: false,
      servername: parsed.hostname
    };
  } catch {
    return { rejectUnauthorized: false };
  }
}

function classifyPgError(error) {
  const code = error?.code || "";
  const message = String(error?.message || "");
  if (["ENOTFOUND", "EAI_AGAIN"].includes(code)) return "dns";
  if (["ECONNREFUSED", "ECONNRESET", "ENETUNREACH", "EHOSTUNREACH", "EPIPE"].includes(code)) return "tcp";
  if (/ssl|tls|certificate/i.test(message) || code.startsWith("ERR_TLS_")) return "tls";
  if (code === "28P01" || code === "28000" || /password authentication failed/i.test(message)) return "auth";
  if (code === "ETIMEDOUT" || /connection timeout|timeout expired|terminated due to connection timeout/i.test(message)) {
    return "timeout";
  }
  if (code && /^[0-9A-Z]{5}$/.test(code)) return "query";
  return "unknown";
}

function isRetryableConnectionError(error) {
  const category = classifyPgError(error);
  return category === "timeout" || category === "tcp" || category === "dns";
}

function createPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not configured.");
  }

  const isServerless = Boolean(process.env.VERCEL);
  const maxConnections = Number(process.env.PG_POOL_MAX) || (isServerless ? 3 : 10);
  const connectionTimeoutMillis = Number(process.env.PG_CONNECTION_TIMEOUT_MS) || (isServerless ? 10000 : 20000);

  const pool = new Pool({
    connectionString,
    ssl: resolveSslConfig(connectionString),
    max: maxConnections,
    idleTimeoutMillis: isServerless ? 10000 : 30000,
    connectionTimeoutMillis,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    allowExitOnIdle: isServerless
  });

  // Prevent unhandled error events when pooled idle connections are closed by Supabase.
  pool.on("error", (error) => {
    const category = classifyPgError(error);
    console.error(`PostgreSQL idle client error [category=${category} code=${error?.code || "none"}]: ${error?.message || "unknown"}`);
  });

  return pool;
}

async function connectWithRetry(pool, { retries = 2, delayMs = 1000 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= retries + 1; attempt += 1) {
    try {
      return await pool.connect();
    } catch (error) {
      lastError = error;
      const category = classifyPgError(error);
      if (attempt <= retries && isRetryableConnectionError(error)) {
        console.warn(
          `PostgreSQL connect attempt ${attempt}/${retries + 1} failed [category=${category}]; retrying in ${delayMs}ms...`
        );
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

let cachedPool = globalThis.__hulPgPool || null;

function getPool() {
  if (!cachedPool) {
    cachedPool = createPool();
    if (process.env.VERCEL) {
      globalThis.__hulPgPool = cachedPool;
    }
  }
  return cachedPool;
}

async function query(text, params = []) {
  const retries = Number(process.env.PG_CONNECT_RETRIES ?? 2);
  const client = await connectWithRetry(getPool(), { retries, delayMs: 1000 });
  try {
    return await client.query(text, params);
  } finally {
    client.release();
  }
}

async function withTransaction(callback) {
  const client = await connectWithRetry(getPool(), { retries: 1, delayMs: 500 });
  try {
    await client.query("BEGIN");
    const result = await callback(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors so the original error propagates.
    }
    throw error;
  } finally {
    client.release();
  }
}

async function applySchema(poolOrClient = null) {
  const schemaPath = path.join(__dirname, "schema.sql");
  const sql = fs.readFileSync(schemaPath, "utf8");
  const executor = poolOrClient || getPool();
  await executor.query(sql);
}

async function closePool() {
  if (cachedPool) {
    const toClose = cachedPool;
    cachedPool = null;
    if (globalThis.__hulPgPool === toClose) {
      delete globalThis.__hulPgPool;
    }
    await toClose.end();
  }
}

module.exports = {
  applySchema,
  classifyPgError,
  closePool,
  connectWithRetry,
  createPool,
  getPool,
  isRetryableConnectionError,
  loadLocalEnv,
  query,
  resolveSslConfig,
  withTransaction
};
