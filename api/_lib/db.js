// Postgres connection for the /api functions (DigitalOcean Managed PostgreSQL).
// Server-only: the browser never sees DATABASE_URL. Set it in .env (local) and in Vercel → Environment Variables.
//   DATABASE_URL=postgresql://doadmin:PASSWORD@HOST:25060/telegram-channel-db?sslmode=require
//   DB_SCHEMA=bhw                     (the schema that holds this app's tables)
//   DATABASE_CA_CERT=-----BEGIN ...   (optional: DigitalOcean's CA certificate, to verify the server)
//   DB_POOL_MAX=3                     (optional: connections per server instance)
import pg from "pg";

const clean = v => String(v ?? "").trim();

export function dbConfigured() {
  return !!clean(process.env.DATABASE_URL);
}

// Schema name is put into SQL, so only plain identifiers are accepted.
export function dbSchema() {
  const s = clean(process.env.DB_SCHEMA) || "bhw";
  if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw new Error(`DB_SCHEMA "${s}" isn't a valid schema name`);
  return s;
}

// Fully qualified table name, e.g. T("bhw_threads") -> "bhw"."bhw_threads".
// Schema-qualified names also work through a DigitalOcean connection pool (which ignores search_path settings).
export const T = table => `"${dbSchema()}"."${table}"`;

// sslmode in the URL is handled here instead of by the driver: DigitalOcean's certificate is signed by
// DigitalOcean's own CA, so plain "require" means "encrypted" unless DATABASE_CA_CERT is given to verify it.
function badUrl(message) {
  const e = new Error(message); e.status = 503; e.code = "bad_db_url"; e.app = true;
  return e;
}

export function connectionOptions(url = process.env.DATABASE_URL, caCert = process.env.DATABASE_CA_CERT) {
  const raw = clean(url).replace(/^["']|["']$/g, "");
  if (!/^postgres(ql)?:\/\//i.test(raw)) throw badUrl("DATABASE_URL must start with postgresql:// (format: postgresql://doadmin:PASSWORD@HOST:25060/telegram-channel-db?sslmode=require)");
  let u;
  try { u = new URL(raw); }
  catch { throw badUrl("DATABASE_URL isn't a valid address. If the password has # @ / ? or spaces, write # as %23 and @ as %40 (format: postgresql://doadmin:PASSWORD@HOST:25060/telegram-channel-db?sslmode=require)"); }
  if (!u.password && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) throw badUrl(`DATABASE_URL has no password. It must look like postgresql://doadmin:PASSWORD@HOST:25060/... (right now the part before @ is read as the user name "${u.username.slice(0, 4)}…")`);
  const mode = (u.searchParams.get("sslmode") || "require").toLowerCase();
  ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"].forEach(k => u.searchParams.delete(k));
  const ca = clean(caCert).replace(/\\n/g, "\n");
  const ssl = mode === "disable" ? false : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };
  return { connectionString: u.toString(), ssl };
}

function pool() {
  if (!dbConfigured()) {
    const e = new Error("The database isn't set up on the server. Add DATABASE_URL in Vercel → Settings → Environment Variables (or in .env for npm run dev), then redeploy");
    e.status = 503; e.code = "no_db"; e.app = true;
    throw e;
  }
  // reused across requests while a serverless instance stays warm
  if (!globalThis.__bhwPool) {
    const p = new pg.Pool({
      ...connectionOptions(),
      max: Number(process.env.DB_POOL_MAX) || 3,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 8000
    });
    p.on("error", e => console.error("[db] idle connection error:", e.message));
    globalThis.__bhwPool = p;
  }
  return globalThis.__bhwPool;
}

// Turn driver errors into messages the app can show
export function friendlyDbError(e) {
  if (e?.app) return e;
  const out = new Error(e?.message || "Database error");
  out.app = true;
  const code = e?.code || "";
  out.pgCode = code;                       // the original database error, for callers that show it as is
  out.original = e?.message || "";
  if (code === "23505") { out.status = 409; out.code = "duplicate"; out.message = "duplicate"; }
  else if (code === "42P01" || code === "3F000") { out.status = 500; out.code = "no_tables"; out.message = `The app's tables weren't found in schema "${dbSchema()}". Run db/digitalocean_setup.sql once`; }
  else if (code === "42703") { out.status = 500; out.code = "bad_column"; out.message = "The database is missing a column. Run db/digitalocean_setup.sql once"; }
  else if (code === "28P01") { out.status = 503; out.code = "db_auth"; out.message = "The database rejected the password in DATABASE_URL"; }
  else if (code === "3D000") { out.status = 503; out.code = "db_missing"; out.message = "The database named in DATABASE_URL doesn't exist"; }
  else if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|timeout exceeded when trying to connect|Connection terminated/i.test(`${code} ${e?.message}`)) {
    out.status = 503; out.code = "db_unreachable";
    const host = (() => { try { return new URL(clean(process.env.DATABASE_URL).replace(/^["']|["']$/g, "")).host; } catch { return "?"; } })();
    out.message = `Can't reach the database at ${host} (${code || "error"}: ${String(e?.message || "").slice(0, 120)}). Check DATABASE_URL, and that this server is allowed under Network Access (trusted sources) in DigitalOcean`;
  } else { out.status = 500; out.code = "db_error"; }
  return out;
}

// Run several statements on one connection (e.g. a read-only transaction). Releases the connection afterwards.
export async function withClient(fn) {
  let client;
  try { client = await pool().connect(); }
  catch (e) { throw friendlyDbError(e); }
  try { return await fn(client); }
  catch (e) { throw friendlyDbError(e); }
  finally { client.release(); }
}

export async function query(text, params = []) {
  try { return await pool().query(text, params); }
  catch (e) { throw friendlyDbError(e); }
}
