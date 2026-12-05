#!/usr/bin/env bash
# BHW database service: installs/updates it on this droplet (telegram-channel-db).
# Vercel's /api/db forwards database requests here; this droplet is allowed by the database's
# Network Access list, so the list never needs to change.
#
#   Run as root:  bash setup-droplet.sh
#   Safe to run again (updates the code, keeps your key, certificate and settings).
#   Change settings later:  nano /opt/bhw-db/.env   then   systemctl restart bhw-db
set -euo pipefail

APP=/opt/bhw-db
PORT=8787

[ "$(id -u)" = 0 ] || { echo "Please run as root."; exit 1; }

echo "== 1/6 Node.js"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  apt-get update -qq && apt-get install -y -qq nodejs npm >/dev/null
fi
NODE=$(command -v node); echo "   $($NODE --version) at $NODE"
command -v npm >/dev/null || apt-get install -y -qq npm >/dev/null

echo "== 2/6 Service code in $APP"
mkdir -p "$APP"
cat > "$APP/db-server.mjs" <<'BHW_SERVER_EOF'
// server/db-server.mjs
import https from "node:https";
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";

// api/_lib/http.js
function httpError(status, message, code, retryAfter) {
  const e = new Error(message);
  e.status = status;
  e.app = true;
  if (code) e.code = code;
  if (retryAfter) e.retryAfter = retryAfter;
  return e;
}

// api/_lib/db.js
import pg from "pg";
var clean = (v) => String(v ?? "").trim();
function dbConfigured() {
  return !!clean(process.env.DATABASE_URL);
}
function dbSchema() {
  const s = clean(process.env.DB_SCHEMA) || "bhw";
  if (!/^[a-z_][a-z0-9_]*$/i.test(s)) throw new Error(`DB_SCHEMA "${s}" isn't a valid schema name`);
  return s;
}
var T = (table) => `"${dbSchema()}"."${table}"`;
function badUrl(message) {
  const e = new Error(message);
  e.status = 503;
  e.code = "bad_db_url";
  e.app = true;
  return e;
}
function connectionOptions(url = process.env.DATABASE_URL, caCert = process.env.DATABASE_CA_CERT) {
  const raw = clean(url).replace(/^["']|["']$/g, "");
  if (!/^postgres(ql)?:\/\//i.test(raw)) throw badUrl("DATABASE_URL must start with postgresql:// (format: postgresql://doadmin:PASSWORD@HOST:25060/telegram-channel-db?sslmode=require)");
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw badUrl("DATABASE_URL isn't a valid address. If the password has # @ / ? or spaces, write # as %23 and @ as %40 (format: postgresql://doadmin:PASSWORD@HOST:25060/telegram-channel-db?sslmode=require)");
  }
  if (!u.password && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) throw badUrl(`DATABASE_URL has no password. It must look like postgresql://doadmin:PASSWORD@HOST:25060/... (right now the part before @ is read as the user name "${u.username.slice(0, 4)}\u2026")`);
  const mode = (u.searchParams.get("sslmode") || "require").toLowerCase();
  ["sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"].forEach((k) => u.searchParams.delete(k));
  const ca = clean(caCert).replace(/\\n/g, "\n");
  const ssl = mode === "disable" ? false : ca ? { ca, rejectUnauthorized: true } : { rejectUnauthorized: false };
  return { connectionString: u.toString(), ssl };
}
function pool() {
  if (!dbConfigured()) {
    const e = new Error("The database isn't set up on the server. Add DATABASE_URL in Vercel \u2192 Settings \u2192 Environment Variables (or in .env for npm run dev), then redeploy");
    e.status = 503;
    e.code = "no_db";
    e.app = true;
    throw e;
  }
  if (!globalThis.__bhwPool) {
    const p = new pg.Pool({
      ...connectionOptions(),
      max: Number(process.env.DB_POOL_MAX) || 3,
      idleTimeoutMillis: 1e4,
      connectionTimeoutMillis: 8e3
    });
    p.on("error", (e) => console.error("[db] idle connection error:", e.message));
    globalThis.__bhwPool = p;
  }
  return globalThis.__bhwPool;
}
function friendlyDbError(e) {
  if (e?.app) return e;
  const out = new Error(e?.message || "Database error");
  out.app = true;
  const code = e?.code || "";
  if (code === "23505") {
    out.status = 409;
    out.code = "duplicate";
    out.message = "duplicate";
  } else if (code === "42P01" || code === "3F000") {
    out.status = 500;
    out.code = "no_tables";
    out.message = `The app's tables weren't found in schema "${dbSchema()}". Run db/digitalocean_setup.sql once`;
  } else if (code === "42703") {
    out.status = 500;
    out.code = "bad_column";
    out.message = "The database is missing a column. Run db/digitalocean_setup.sql once";
  } else if (code === "28P01") {
    out.status = 503;
    out.code = "db_auth";
    out.message = "The database rejected the password in DATABASE_URL";
  } else if (code === "3D000") {
    out.status = 503;
    out.code = "db_missing";
    out.message = "The database named in DATABASE_URL doesn't exist";
  } else if (/ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|timeout exceeded when trying to connect|Connection terminated/i.test(`${code} ${e?.message}`)) {
    out.status = 503;
    out.code = "db_unreachable";
    const host = (() => {
      try {
        return new URL(clean(process.env.DATABASE_URL).replace(/^["']|["']$/g, "")).host;
      } catch {
        return "?";
      }
    })();
    out.message = `Can't reach the database at ${host} (${code || "error"}: ${String(e?.message || "").slice(0, 120)}). Check DATABASE_URL, and that this server is allowed under Network Access (trusted sources) in DigitalOcean`;
  } else {
    out.status = 500;
    out.code = "db_error";
  }
  return out;
}
async function query(text, params = []) {
  try {
    return await pool().query(text, params);
  } catch (e) {
    throw friendlyDbError(e);
  }
}

// api/_lib/dbActions.js
var THREAD_COLS = ["id", "account_slot", "account_name", "title", "thread_title", "is_template", "status", "blocks", "bbcode", "created_at", "updated_at"];
var COMPETITOR_COLS = ["url", "url_normalized", "site", "title", "status", "error", "raw_content", "analysis"];
var IMAGE_COLS = ["account_slot", "kind", "instructions", "spec", "url"];
var JSON_COLS = /* @__PURE__ */ new Set(["blocks", "data", "raw_content", "analysis", "spec"]);
var val = (col, v) => v === void 0 ? null : JSON_COLS.has(col) && v !== null ? JSON.stringify(v) : v;
var pick = (row, cols) => cols.filter((c) => row && row[c] !== void 0);
var need = (v, what) => {
  if (v === void 0 || v === null || v === "") throw httpError(400, `Missing ${what}`, "bad_request");
  return v;
};
var one = (res) => res.rows[0] || null;
function insertSql(table, row, cols) {
  if (!cols.length) throw httpError(400, "Nothing to save", "bad_request");
  const ph = cols.map((_, i) => `$${i + 1}`).join(", ");
  return { text: `insert into ${T(table)} (${cols.join(", ")}) values (${ph}) returning *`, values: cols.map((c) => val(c, row[c])) };
}
var actions = {
  // ---------- saved threads ----------
  async listThreads() {
    return (await query(`select * from ${T("bhw_threads")} order by updated_at desc nulls last limit 500`)).rows;
  },
  async upsertThread({ row }) {
    need(row?.id, "thread id");
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const r = { ...row, status: row.status || "draft", is_template: !!row.is_template, blocks: row.blocks ?? [], created_at: row.created_at || now, updated_at: row.updated_at || now };
    const cols = THREAD_COLS;
    const ph = cols.map((_, i) => `$${i + 1}`).join(", ");
    const updates = cols.filter((c) => c !== "id").map((c) => `${c} = excluded.${c}`).join(", ");
    await query(`insert into ${T("bhw_threads")} (${cols.join(", ")}) values (${ph}) on conflict (id) do update set ${updates}`, cols.map((c) => val(c, r[c])));
    return { ok: true };
  },
  async deleteThread({ id }) {
    await query(`delete from ${T("bhw_threads")} where id = $1`, [need(id, "thread id")]);
    return { ok: true };
  },
  // ---------- account branding ----------
  async listAccounts() {
    return (await query(`select * from ${T("bhw_accounts")}`)).rows;
  },
  async upsertAccount({ slot, data, updatedAt }) {
    need(slot, "account slot");
    await query(
      `insert into ${T("bhw_accounts")} (slot, data, updated_at) values ($1, $2, $3)
       on conflict (slot) do update set data = excluded.data, updated_at = excluded.updated_at`,
      [slot, val("data", data ?? {}), updatedAt || (/* @__PURE__ */ new Date()).toISOString()]
    );
    return { ok: true };
  },
  // ---------- competitor research ----------
  async competitorCounts() {
    const r = one(await query(`select count(*) as total, count(*) filter (where status = 'analyzed') as analyzed from ${T("competitor_threads")}`));
    return { total: Number(r?.total || 0), analyzed: Number(r?.analyzed || 0) };
  },
  async listCompetitors() {
    return (await query(`select * from ${T("competitor_threads")} order by created_at desc limit 500`)).rows;
  },
  async insertCompetitor({ row }) {
    need(row?.url, "url");
    need(row?.url_normalized, "normalized url");
    const q = insertSql("competitor_threads", row, pick(row, COMPETITOR_COLS));
    return one(await query(q.text, q.values));
  },
  async updateCompetitor({ id, patch }) {
    need(id, "competitor id");
    const cols = pick(patch, COMPETITOR_COLS);
    const sets = cols.map((c, i) => `${c} = $${i + 2}`).concat("updated_at = now()").join(", ");
    const r = one(await query(`update ${T("competitor_threads")} set ${sets} where id = $1 returning *`, [id, ...cols.map((c) => val(c, patch[c]))]));
    if (!r) throw httpError(404, "That competitor thread no longer exists", "not_found");
    return r;
  },
  async deleteCompetitor({ id }) {
    await query(`delete from ${T("competitor_threads")} where id = $1`, [need(id, "competitor id")]);
    return { ok: true };
  },
  // ---------- generated graphics library ----------
  async insertImage({ row }) {
    need(row?.url, "image url");
    const q = insertSql("bhw_images", row, pick(row, IMAGE_COLS));
    return one(await query(q.text, q.values));
  },
  async listImages({ accountSlot }) {
    const has = accountSlot !== void 0 && accountSlot !== null && accountSlot !== "";
    return (await query(
      `select * from ${T("bhw_images")} ${has ? "where account_slot = $1" : ""} order by created_at desc limit 60`,
      has ? [accountSlot] : []
    )).rows;
  },
  // ---------- health check + AI usage cap (server-side callers only) ----------
  async ping() {
    const r = one(await query(`select count(*) as threads from ${T("bhw_threads")}`));
    return { schema: dbSchema(), threads: Number(r?.threads || 0) };
  },
  async countUsage({ kind, limit }) {
    const r = one(await query(`select count(*) as used from ${T("ai_usage")} where created_at >= now() - interval '24 hours'`));
    const used = Number(r?.used || 0);
    if (limit && used >= Number(limit)) return { allowed: false, used };
    await query(`insert into ${T("ai_usage")} (kind) values ($1)`, [kind || null]);
    return { allowed: true, used: used + 1 };
  }
};
var DB_ACTIONS = Object.keys(actions);
async function runAction(body) {
  const fn = Object.prototype.hasOwnProperty.call(actions, body?.action) ? actions[body.action] : null;
  if (!fn) throw httpError(400, `Unknown database action "${body?.action}"`, "bad_action");
  return fn(body);
}

// server/db-server.mjs
var MAX_BODY = 6 * 1024 * 1024;
var PORT = Number(process.env.PORT) || 8787;
var currentKey = () => String(process.env.DB_PROXY_KEY || "").trim();
function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}
function keyOk(given, key) {
  const a = Buffer.from(String(given || ""));
  const b = Buffer.from(key);
  return key.length >= 32 && a.length === b.length && crypto.timingSafeEqual(a, b);
}
function createHandler(run = runAction, getKey = currentKey) {
  return async (req, res) => {
    const path = (req.url || "").split("?")[0];
    if (req.method === "GET" && path === "/health") return json(res, 200, { ok: true });
    if (path !== "/api/db") return json(res, 404, { error: "Not found" });
    if (req.method !== "POST") return json(res, 405, { error: "Use POST" });
    if (!keyOk(req.headers["x-bhw-proxy-key"], getKey())) return json(res, 401, { error: "Wrong key", code: "bad_key" });
    const chunks = [];
    let size = 0;
    try {
      for await (const c of req) {
        size += c.length;
        if (size > MAX_BODY) return json(res, 413, { error: "Too large", code: "too_large" });
        chunks.push(c);
      }
    } catch {
      return json(res, 400, { error: "Bad request" });
    }
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
    } catch {
      return json(res, 400, { error: "Invalid JSON", code: "bad_request" });
    }
    try {
      json(res, 200, { data: await run(body) });
    } catch (e) {
      if (!e.app) console.error(e);
      json(res, e.status || 500, { error: e.message || "Server error", code: e.code || null });
    }
  };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  if (currentKey().length < 32) {
    console.error("DB_PROXY_KEY must be set (at least 32 characters)");
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL must be set");
    process.exit(1);
  }
  const handler = createHandler();
  const certFile = process.env.TLS_CERT_FILE, keyFile = process.env.TLS_KEY_FILE;
  const server = certFile && keyFile ? https.createServer({ cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }, handler) : http.createServer(handler);
  server.requestTimeout = 3e4;
  server.listen(PORT, "0.0.0.0", () => console.log(`[bhw-db] listening on ${certFile ? "https" : "http"}://0.0.0.0:${PORT} (schema ${process.env.DB_SCHEMA || "bhw"})`));
}
export {
  createHandler
};
BHW_SERVER_EOF
cat > "$APP/package.json" <<'EOF'
{ "name": "bhw-db-service", "private": true, "type": "module", "dependencies": { "pg": "^8.23.1" } }
EOF
(cd "$APP" && npm install --omit=dev --no-audit --no-fund --silent)

echo "== 3/6 Service user"
id -u bhwdb >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin bhwdb

echo "== 4/6 HTTPS certificate"
IP=$(curl -sf --max-time 3 http://169.254.169.254/metadata/v1/interfaces/public/0/ipv4/address || true)
[[ "$IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || IP=$(hostname -I | awk '{print $1}')
[[ "$IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "   Couldn't find this droplet's public IP."; exit 1; }
if [ ! -f "$APP/cert.pem" ]; then
  openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -subj "/CN=bhw-db" \
    -addext "subjectAltName=IP:$IP" -keyout "$APP/key.pem" -out "$APP/cert.pem" 2>/dev/null
  echo "   created for $IP (valid 10 years)"
else
  echo "   keeping the existing certificate"
fi
chown bhwdb "$APP/key.pem"; chmod 600 "$APP/key.pem"; chmod 644 "$APP/cert.pem"

echo "== 5/6 Settings"
if [ ! -f "$APP/.env" ]; then
  echo "   Paste the database connection string (user doadmin, database telegram-channel-db)."
  echo "   Best: DigitalOcean > database > Connection Details > VPC network > Connection string,"
  echo "   with /defaultdb changed to /telegram-channel-db at the end."
  read -rp "   DATABASE_URL: " DBURL
  DBURL=$(printf '%s' "$DBURL" | tr -d '\r' | sed -e 's/^["'\'']//' -e 's/["'\'']$//')
  case "$DBURL" in postgres://*|postgresql://*) ;; *) echo "   That doesn't start with postgresql:// - run the script again."; exit 1;; esac
  KEY=$(openssl rand -hex 32)
  umask 077
  cat > "$APP/.env" <<EOF
DATABASE_URL=$DBURL
DB_SCHEMA=bhw
DB_PROXY_KEY=$KEY
TLS_CERT_FILE=$APP/cert.pem
TLS_KEY_FILE=$APP/key.pem
PORT=$PORT
EOF
  umask 022
else
  echo "   keeping $APP/.env"
fi
chmod 600 "$APP/.env"
KEY=$(grep '^DB_PROXY_KEY=' "$APP/.env" | cut -d= -f2-)

echo "== 6/6 Start the service"
cat > /etc/systemd/system/bhw-db.service <<EOF
[Unit]
Description=BHW database service (Vercel /api/db -> Postgres)
After=network-online.target
Wants=network-online.target

[Service]
EnvironmentFile=$APP/.env
ExecStart=$NODE $APP/db-server.mjs
User=bhwdb
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable bhw-db >/dev/null 2>&1
systemctl restart bhw-db
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow "$PORT/tcp" >/dev/null && echo "   opened port $PORT in ufw"; fi
sleep 2

echo
if ! systemctl is-active --quiet bhw-db; then
  echo "!! The service didn't start. Last log lines:"; journalctl -u bhw-db -n 20 --no-pager; exit 1
fi
PING=$(curl -sk --max-time 15 -H "Content-Type: application/json" -H "X-BHW-Proxy-Key: $KEY" -d '{"action":"ping"}' "https://127.0.0.1:$PORT/api/db" || true)
echo "Database test: $PING"
case "$PING" in *'"threads"'*) echo "   OK: the service can read your BHW threads." ;;
  *) echo "!! The service runs but can't use the database. Check DATABASE_URL in $APP/.env and that this droplet"
     echo "   is listed under the database's Network Access, then: systemctl restart bhw-db" ;; esac

echo
echo "================ Add these 3 in Vercel > Settings > Environment Variables ================"
echo "DB_PROXY_URL"
echo "https://$IP:$PORT"
echo
echo "DB_PROXY_KEY"
echo "$KEY"
echo
echo "DB_PROXY_CERT   (copy all lines, including BEGIN and END)"
cat "$APP/cert.pem"
echo "=========================================================================================="
echo "Then redeploy on Vercel. Status: systemctl status bhw-db   Logs: journalctl -u bhw-db -f"
