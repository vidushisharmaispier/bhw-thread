#!/usr/bin/env bash
# BHW database service: installs/updates it on this droplet (telegram-channel-db).
# Vercel's /api/db forwards database requests here; this droplet is allowed by the database's
# Network Access list, so the list never needs to change.
#
#   Run as root:  bash setup-droplet.sh
#   With the TG Ad Assistant extension's key:  TG_EXT_KEY=<key from db-api.js> bash setup-droplet.sh
#   Safe to run again (updates the code, keeps your key, certificate and settings).
#   Change settings later:  nano /opt/bhw-db/.env   then   systemctl restart bhw-db
set -euo pipefail

APP=/opt/bhw-db
PORT=8787

[ "$(id -u)" = 0 ] || { echo "Please run as root."; exit 1; }

echo "== 1/8 Node.js"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 18 ]; then
  apt-get update -qq && apt-get install -y -qq nodejs npm >/dev/null
fi
NODE=$(command -v node); echo "   $($NODE --version) at $NODE"
command -v npm >/dev/null || apt-get install -y -qq npm >/dev/null

echo "== 2/8 Service code in $APP"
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
  out.pgCode = code;
  out.original = e?.message || "";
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
async function withClient(fn) {
  let client;
  try {
    client = await pool().connect();
  } catch (e) {
    throw friendlyDbError(e);
  }
  try {
    return await fn(client);
  } catch (e) {
    throw friendlyDbError(e);
  } finally {
    client.release();
  }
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

// server/tg-ext.mjs
var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var CHANNEL_COLS = ["id", "user_id", "account", "ad_title", "channel_name", "telegram_url", "username", "subscribers", "similar_checked_at", "searched_at", "fetched_at"];
var DEFAULT_LIMIT = 1e3;
var MAX_LIMIT = 1e4;
var ok = (data, status = 200) => ({ status, data });
var fail = (status, message, code) => ({ status, data: { message, code: code || null } });
async function listChannels(userId, url, range) {
  const p = url.searchParams;
  const want = (p.get("select") || "*").split(",").map((s) => s.trim()).filter(Boolean);
  const cols = want.includes("*") ? CHANNEL_COLS : want.filter((c) => CHANNEL_COLS.includes(c));
  if (!cols.length) return fail(400, "No valid columns in select");
  const owner = p.get("user_id");
  if (owner && owner !== `eq.${userId}`) return fail(403, "You can only read your own saved channels");
  let orderSql = "id asc";
  const order = p.get("order");
  if (order) {
    const [col, dir] = order.split(".");
    if (!CHANNEL_COLS.includes(col)) return fail(400, `Can't order by ${col}`);
    orderSql = `${col} ${dir === "desc" ? "desc" : "asc"} nulls last, id asc`;
  }
  let offset = Math.max(0, Number(p.get("offset")) || 0);
  let limit = Number(p.get("limit")) || DEFAULT_LIMIT;
  const r = String(range || "").match(/^(\d+)-(\d+)$/);
  if (r) {
    offset = Number(r[1]);
    limit = Number(r[2]) - offset + 1;
  }
  limit = Math.min(Math.max(limit, 1), MAX_LIMIT);
  const res = await query(
    `select ${cols.join(", ")} from telegram.telegram_channels where user_id = $1 order by ${orderSql} limit ${limit} offset ${offset}`,
    [userId]
  );
  return ok(res.rows.map((row) => "id" in row ? { ...row, id: Number(row.id) } : row));
}
async function insertChannels(userId, body) {
  const rows = (Array.isArray(body) ? body : [body]).filter(Boolean);
  if (!rows.length) return ok(null, 201);
  await query(
    `insert into telegram.telegram_channels (user_id, account, ad_title, channel_name, telegram_url, username, fetched_at)
     select $1::uuid, r.account, r.ad_title, left(r.channel_name, 250), coalesce(r.telegram_url, 'https://t.me/' || r.username), r.username, coalesce(r.fetched_at, now())
     from jsonb_to_recordset($2::jsonb) as r(account text, ad_title text, channel_name text, telegram_url text, username text, fetched_at timestamptz)
     where r.username ~ '^[A-Za-z0-9_]{5,32}$'
     on conflict ((lower(username))) do nothing`,
    [userId, JSON.stringify(rows)]
  );
  return ok(null, 201);
}
var RPC = {
  async save_channels_if_new(userId, a) {
    const r = await query(
      `select telegram.save_channels_if_new($1::uuid, $2, $3, $4::jsonb) as r`,
      [userId, a.p_account ?? null, a.p_ad_title ?? null, JSON.stringify(a.p_channels ?? [])]
    );
    return r.rows[0].r;
  },
  async get_similar(userId, a) {
    const r = await query(`select telegram.get_similar($1, $2) as r`, [a.p_username ?? "", Number(a.p_max_age_days) || 30]);
    return r.rows[0].r;
  },
  async suggest_similar_channels(userId, a) {
    const arr = (v) => Array.isArray(v) ? v.map(String) : [];
    const r = await query(
      `select * from telegram.suggest_similar_channels($1::text[], $2::text[], $3::text[], $4::int)`,
      [arr(a.seeds), arr(a.topic_words), arr(a.excluded), Number(a.max_results) || 100]
    );
    return r.rows.map((x) => ({ ...x, score: x.score === null ? null : Number(x.score) }));
  },
  async save_similar(userId, a) {
    const r = await query(
      `select telegram.save_similar($1, $2::jsonb, $3, $4) as r`,
      [a.p_username ?? "", JSON.stringify(a.p_similar ?? []), a.p_level ?? null, a.p_seed ?? null]
    );
    return r.rows[0].r;
  }
};
async function handleTg(req) {
  const userId = String(req?.userId || "");
  if (!UUID.test(userId)) return fail(401, "Missing or invalid user id", "bad_user");
  let url;
  try {
    url = new URL(String(req.path || ""), "http://x");
  } catch {
    return fail(400, "Bad path");
  }
  const method = String(req.method || "GET").toUpperCase();
  try {
    const rpc = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (rpc && method === "POST") {
      const fn = Object.prototype.hasOwnProperty.call(RPC, rpc[1]) ? RPC[rpc[1]] : null;
      if (!fn) return fail(404, `Could not find the function ${rpc[1]}`, "PGRST202");
      return ok(await fn(userId, req.body || {}));
    }
    if (url.pathname === "/rest/v1/telegram_channels") {
      if (method === "GET") return await listChannels(userId, url, req.range);
      if (method === "POST") return await insertChannels(userId, req.body);
    }
    return fail(404, `Not available: ${method} ${url.pathname}`, "not_available");
  } catch (e) {
    if (!e.app) console.error("[tg]", e);
    return fail(e.status && e.status < 600 ? e.status : 500, e.message || "Database error", e.code || "db_error");
  }
}

// server/ci-query.mjs
import pg2 from "pg";
var MAX_ROWS = 2e4;
var CI_TYPES = {
  getTypeParser(oid, format) {
    if (oid === 20 || oid === 1700) return (v) => v === null ? null : Number(v);
    if (oid === 1082) return (v) => v;
    const base = pg2.types.getTypeParser(oid, format);
    if (oid === 1114 || oid === 1184) return (v) => {
      const d = base(v);
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : d;
    };
    return base;
  }
};
function checkSql(sql) {
  const text = String(sql || "").trim().replace(/;\s*$/, "").trim();
  if (!text) throw Object.assign(new Error("Empty query"), { status: 400, app: true });
  if (text.includes(";")) throw Object.assign(new Error("Only one statement per request"), { status: 400, app: true });
  if (!/^(select|with)\b/i.test(text.replace(/^(\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)+/, ""))) throw Object.assign(new Error("Only SELECT queries are allowed"), { status: 400, app: true });
  return text;
}
async function runReadOnly(sql, params = []) {
  const text = checkSql(sql);
  if (!Array.isArray(params)) throw Object.assign(new Error("params must be a list"), { status: 400, app: true });
  return withClient(async (client) => {
    await client.query("begin transaction read only");
    try {
      await client.query("set local statement_timeout = '20s'");
      await client.query("select 1");
      const res = await client.query({ text, values: params, types: CI_TYPES });
      return { rows: res.rows.slice(0, MAX_ROWS), rowCount: res.rowCount };
    } finally {
      await client.query("rollback").catch(() => {
      });
    }
  });
}

// server/db-server.mjs
var MAX_BODY = 6 * 1024 * 1024;
var PORT = Number(process.env.PORT) || 8787;
var currentKey = () => String(process.env.DB_PROXY_KEY || "").trim();
var currentTgKey = () => String(process.env.TG_EXT_KEY || "").trim();
var currentCiKey = () => String(process.env.CI_QUERY_KEY || "").trim();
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
function createHandler(run = runAction, getKey = currentKey, getTgKey = currentTgKey, tg = handleTg, getCiKey = currentCiKey, ci = runReadOnly) {
  return async (req, res) => {
    const path = (req.url || "").split("?")[0];
    if (req.method === "GET" && path === "/health") return json(res, 200, { ok: true });
    const isTg = path === "/tg/sb";
    const isCi = path === "/ci/query";
    if (path !== "/api/db" && !isTg && !isCi) return json(res, 404, { error: "Not found" });
    if (req.method !== "POST") return json(res, 405, { error: "Use POST" });
    const keyGood = isTg ? keyOk(req.headers["x-tg-key"], getTgKey()) : isCi ? keyOk(req.headers["x-ci-key"], getCiKey()) : keyOk(req.headers["x-bhw-proxy-key"], getKey());
    if (!keyGood) return json(res, 401, { error: "Wrong key", message: "Wrong key", code: "bad_key" });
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
    if (isTg) {
      const out = await tg(body);
      return json(res, out.status, out.data);
    }
    if (isCi) {
      try {
        return json(res, 200, await ci(body.sql, body.params || []));
      } catch (e) {
        if (!e.app) console.error(e);
        const raw = e.pgCode && !/^(ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH)$/.test(e.pgCode) && e.code !== "no_db" && e.code !== "bad_db_url";
        return json(res, e.status && e.status < 500 ? e.status : raw ? 400 : e.status || 500, { error: raw ? e.original || e.message : e.message || "Query failed", code: raw ? e.pgCode : e.code || null });
      }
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
cat > "$APP/tg_functions.sql" <<'BHW_SQL_EOF'
-- TG Ad Assistant: database functions in DigitalOcean (database telegram-channel-db, schema telegram).
-- Same behaviour as the Supabase versions in database.sql, but the browser's user id is passed in
-- (p_user) instead of Supabase's auth.uid(). Called only by the droplet service, never by browsers.
-- Safe to run again.

create or replace function telegram.upsert_channel(
    p_username    text,
    p_title       text    default null,
    p_subscribers integer default null
)
returns bigint
language plpgsql
set search_path = telegram
as $$
declare
    v_username text := trim(leading '@' from trim(coalesce(p_username, '')));
    v_id       bigint;
begin
    if v_username !~ '^[A-Za-z0-9_]{5,32}$' then
        return null;
    end if;

    insert into telegram.telegram_channels (username, channel_name, telegram_url, subscribers)
    values (v_username, nullif(left(trim(p_title), 250), ''), 'https://t.me/' || v_username, p_subscribers)
    on conflict ((lower(username))) do update
        set channel_name = coalesce(telegram_channels.channel_name, excluded.channel_name),
            subscribers  = coalesce(excluded.subscribers, telegram_channels.subscribers)
    returning id into v_id;

    return v_id;
end;
$$;

-- Save one channel's similar list (only used if ONLY_TELEGRAM_CHANNELS is switched off in the extension)
create or replace function telegram.save_similar(
    p_username text,
    p_similar  jsonb,
    p_level    integer default null,
    p_seed     text    default null
)
returns json
language plpgsql
set search_path = telegram
as $$
declare
    v_source  bigint;
    v_target  bigint;
    v_item    jsonb;
    v_pos     int := 0;
    v_new     int := 0;
    v_again   int := 0;
    v_ins     boolean;
begin
    v_source := telegram.upsert_channel(p_username);
    if v_source is null then
        raise exception 'Invalid channel username: %', p_username;
    end if;

    for v_item in select * from jsonb_array_elements(coalesce(p_similar, '[]'::jsonb))
    loop
        v_pos := v_pos + 1;
        v_target := telegram.upsert_channel(
            v_item->>'username',
            v_item->>'title',
            case when (v_item->>'subscribers') ~ '^[0-9]+$' then (v_item->>'subscribers')::integer end
        );
        continue when v_target is null or v_target = v_source;

        insert into telegram.similar_links (channel_id, similar_id, position)
        values (v_source, v_target, v_pos)
        on conflict (channel_id, similar_id) do update
            set seen_count   = similar_links.seen_count + 1,
                position     = excluded.position,
                last_seen_at = now()
        returning (xmax = 0) into v_ins;

        if v_ins then v_new := v_new + 1; else v_again := v_again + 1; end if;
    end loop;

    update telegram.telegram_channels
       set similar_checked_at = now(),
           searched_at = case when p_level = 1 then coalesce(searched_at, now()) else searched_at end
     where id = v_source;

    return json_build_object('new_links', v_new, 'seen_again', v_again);
end;
$$;

-- A channel's saved similar list, and whether it's fresh
create or replace function telegram.get_similar(
    p_username     text,
    p_max_age_days integer default 30
)
returns json
language sql
stable
set search_path = telegram
as $$
    select json_build_object(
        'fresh', coalesce(c.similar_checked_at > now() - make_interval(days => p_max_age_days), false),
        'checked_at', c.similar_checked_at,
        'channels', coalesce((
            select json_agg(json_build_object(
                       'username', s.username,
                       'title', s.channel_name,
                       'subscribers', s.subscribers,
                       'position', l.position,
                       'seen_count', l.seen_count)
                   order by l.position nulls last)
            from telegram.similar_links l
            join telegram.telegram_channels s on s.id = l.similar_id
            where l.channel_id = c.id
        ), '[]'::json)
    )
    from (select null) dummy
    left join telegram.telegram_channels c on lower(c.username) = lower(trim(leading '@' from p_username));
$$;

-- Save channels from an ad; a channel already anywhere in the table is never inserted again
create or replace function telegram.save_channels_if_new(
    p_user     uuid,
    p_account  text,
    p_ad_title text,
    p_channels jsonb
)
returns json
language plpgsql
set search_path = telegram
as $$
declare
    v_total int := 0;
    v_saved int := 0;
begin
    if p_user is null then
        raise exception 'Not authenticated';
    end if;

    -- one save at a time, so two tabs can't insert the same channel together
    perform pg_advisory_xact_lock(hashtext('telegram_channels_save'));

    with incoming as (
        select distinct on (lower(trim(leading '@' from c->>'username')))
               trim(leading '@' from c->>'username')                              as username,
               coalesce(nullif(trim(c->>'channel_name'), ''), c->>'username')    as channel_name
        from jsonb_array_elements(coalesce(p_channels, '[]'::jsonb)) as c
        where (c->>'username') ~ '^@?[A-Za-z0-9_]{5,32}$'
    ),
    inserted as (
        insert into telegram.telegram_channels
            (user_id, account, ad_title, channel_name, telegram_url, username, fetched_at)
        select p_user, p_account, p_ad_title, left(i.channel_name, 250), 'https://t.me/' || i.username, i.username, now()
        from incoming i
        where not exists (
            select 1 from telegram.telegram_channels t
            where lower(t.username) = lower(i.username)
        )
        on conflict ((lower(username))) do nothing
        returning 1
    )
    select (select count(*) from incoming), (select count(*) from inserted)
      into v_total, v_saved;

    return json_build_object('saved', v_saved, 'duplicates', v_total - v_saved);
end;
$$;

-- Suggestions: channels that appear in saved ads together with the seed channels, then by topic words
create or replace function telegram.suggest_similar_channels(
    seeds        text[],
    topic_words  text[] default '{}',
    excluded     text[] default '{}',
    max_results  int    default 100
)
returns table (
    username     text,
    channel_name text,
    reason       text,
    score        numeric,
    shared_ads   int
)
language sql
stable
set search_path = telegram
as $$
    with ch as (
        select distinct on (c.user_id, lower(c.account), lower(c.ad_title), lower(c.username))
               c.user_id,
               lower(c.account)  as acc,
               lower(c.ad_title) as ttl,
               lower(c.username) as u,
               c.username,
               c.channel_name
        from telegram.telegram_channels c
        where c.username is not null and c.username <> ''
    ),
    seed as (
        select distinct lower(trim(leading '@' from s)) as u
        from unnest(coalesce(seeds, '{}')) s
        where trim(s) <> ''
    ),
    ex as (
        select lower(trim(leading '@' from e)) as u from unnest(coalesce(excluded, '{}')) e
        union
        select u from seed
    ),
    ads as (
        select ch.user_id, ch.acc, ch.ttl, count(*) as overlap
        from ch join seed on ch.u = seed.u
        group by ch.user_id, ch.acc, ch.ttl
    ),
    together as (
        select ch.u,
               max(ch.username)     as username,
               max(ch.channel_name) as channel_name,
               sum(ads.overlap)::numeric as score,
               count(*)::int        as shared_ads
        from ch
        join ads on ch.user_id = ads.user_id and ch.acc = ads.acc and ch.ttl = ads.ttl
        where ch.u not in (select u from ex)
        group by ch.u
    ),
    words as (
        select distinct lower(w) as w
        from unnest(coalesce(topic_words, '{}')) w
        where length(w) >= 3
        limit 40
    ),
    topic as (
        select ch.u,
               max(ch.username)     as username,
               max(ch.channel_name) as channel_name,
               count(distinct words.w)::numeric as score
        from ch
        join words on lower(coalesce(ch.channel_name, '')) like '%' || words.w || '%'
                   or ch.u like '%' || words.w || '%'
        where ch.u not in (select u from ex)
          and ch.u not in (select u from together)
        group by ch.u
    )
    select * from (
        select username, channel_name, 'together'::text as reason, score, shared_ads from together
        union all
        select username, channel_name, 'topic'::text, score, 0 from topic
    ) r
    order by (r.reason = 'together') desc, r.score desc, r.shared_ads desc, r.username
    limit least(greatest(coalesce(max_results, 100), 1), 3000);
$$;

-- fast "own rows" reads for each browser
create index if not exists telegram_channels_user_id_idx on telegram.telegram_channels (user_id, id);

-- ---------------------------------------------------------------------
-- Channel Intel dashboard functions (tcd_status_summary, tcd_daily_checked, tcd_size_tiers,
-- tcd_media_totals, …). They came over from Supabase into the public schema but still point at
-- public.* tables, which moved to the telegram schema. Copy each one into telegram, pointing at
-- telegram.* (the public copies are left as they are).
-- ---------------------------------------------------------------------
do $$
declare
    r   record;
    def text;
begin
    -- while copying, table names without a schema mean the telegram tables
    perform set_config('search_path', 'telegram, public', true);

    for r in select p.oid, p.proname
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname like 'tcd\_%' and p.prokind = 'f'
    loop
        def := pg_get_functiondef(r.oid);
        def := regexp_replace(def, '\mpublic\.', 'telegram.', 'g');
        def := regexp_replace(def, 'SET search_path TO [^\n]*', 'SET search_path TO ''telegram'', ''public''', 'g');
        begin
            execute def;
        exception when others then
            raise notice 'tcd function % not copied: %', r.proname, sqlerrm;
        end;
    end loop;

    -- table names without a schema inside the copies must mean the telegram tables
    for r in select p.oid::regprocedure as sig
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'telegram' and p.proname like 'tcd\_%'
    loop
        execute format('alter function %s set search_path = telegram, public', r.sig);
    end loop;
end $$;
BHW_SQL_EOF
cat > "$APP/package.json" <<'EOF'
{ "name": "bhw-db-service", "private": true, "type": "module", "dependencies": { "pg": "^8.23.1" } }
EOF
(cd "$APP" && npm install --omit=dev --no-audit --no-fund --silent)

echo "== 3/8 Service user"
id -u bhwdb >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin bhwdb

echo "== 4/8 HTTPS certificate"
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

echo "== 5/8 Settings"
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
if [ -n "${TG_EXT_KEY:-}" ]; then
  grep -q '^TG_EXT_KEY=' "$APP/.env" && sed -i "s#^TG_EXT_KEY=.*#TG_EXT_KEY=$TG_EXT_KEY#" "$APP/.env" || echo "TG_EXT_KEY=$TG_EXT_KEY" >> "$APP/.env"
  echo "   TG Ad Assistant key saved"
fi
grep -q '^CI_QUERY_KEY=' "$APP/.env" || { echo "CI_QUERY_KEY=$(openssl rand -hex 32)" >> "$APP/.env"; echo "   Channel Intel key created"; }
chmod 600 "$APP/.env"
KEY=$(grep '^DB_PROXY_KEY=' "$APP/.env" | cut -d= -f2-)
CIKEY=$(grep '^CI_QUERY_KEY=' "$APP/.env" | cut -d= -f2-)

echo "== 6/8 Start the service"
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
echo "== 7/8 TG Ad Assistant database functions (schema telegram)"
if ! command -v psql >/dev/null; then apt-get install -y -qq postgresql-client >/dev/null; fi
DBURL=$(grep '^DATABASE_URL=' "$APP/.env" | cut -d= -f2-)
if psql "$DBURL" -v ON_ERROR_STOP=1 -q -f "$APP/tg_functions.sql" >/tmp/tg_functions.log 2>&1; then
  echo "   installed: save_channels_if_new, get_similar, suggest_similar_channels, save_similar"
else
  echo "!! Couldn't install them:"; tail -5 /tmp/tg_functions.log
fi

echo "== 8/8 Public HTTPS address for the extension"
TG_HOST="tgapi.$(echo "$IP" | tr . -).sslip.io"
BUSY=$(ss -ltnpH '( sport = :80 or sport = :443 )' 2>/dev/null | grep -v caddy || true)
if [ -n "$BUSY" ]; then
  echo "!! Ports 80/443 are already used by another program, so the HTTPS address wasn't set up:"; echo "$BUSY"
else
  command -v caddy >/dev/null || apt-get install -y -qq caddy >/dev/null
  cat > /etc/caddy/Caddyfile <<EOF
# TG Ad Assistant extension -> bhw-db service (only /tg/* is public)
$TG_HOST {
    handle /tg/* {
        reverse_proxy https://127.0.0.1:$PORT {
            transport http {
                tls_insecure_skip_verify
            }
        }
    }
    respond 404
}
EOF
  if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi
  systemctl enable caddy >/dev/null 2>&1; systemctl restart caddy
  echo "   https://$TG_HOST  (getting a free certificate, up to a minute...)"
  TG_TEST=""
  for i in $(seq 1 20); do
    TG_TEST=$(curl -s --max-time 10 -o /dev/null -w '%{http_code}' -X POST "https://$TG_HOST/tg/sb" -H "Content-Type: application/json" -d '{}' || true)
    [ "$TG_TEST" = "401" ] && break
    sleep 5
  done
  if [ "$TG_TEST" = "401" ]; then echo "   OK: the extension's address works (with a valid certificate)"
  else echo "!! The address isn't answering yet (got '$TG_TEST'). Check that ports 80 and 443 are open in DigitalOcean > Networking > Firewalls, then: systemctl restart caddy"; fi
fi
grep -q '^TG_EXT_KEY=' "$APP/.env" || echo "!! TG_EXT_KEY isn't set: run again as  TG_EXT_KEY=<key from the extension's db-api.js> bash setup-droplet.sh"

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
echo
echo "========== Channel Intel dashboard (its own Vercel project) > Environment Variables =========="
echo "DB_PROXY_URL    https://$IP:$PORT"
echo "DB_SCHEMA       telegram"
echo "DB_PROXY_CERT   the same certificate as above"
echo "CI_QUERY_KEY"
echo "$CIKEY"
echo "=========================================================================================="
echo "Then redeploy on Vercel. Status: systemctl status bhw-db   Logs: journalctl -u bhw-db -f"
