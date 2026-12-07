// TG Ad Assistant extension → DigitalOcean (database telegram-channel-db, schema telegram).
// The extension used to call Supabase directly. Its small adapter (db-api.js) now sends the same
// requests here instead: { userId, method, path, range, body }. Only the few request shapes the
// extension really uses are accepted; anything else is refused. No SQL ever comes from the browser.
import { query } from "../api/_lib/db.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CHANNEL_COLS = ["id", "user_id", "account", "ad_title", "channel_name", "telegram_url", "username", "subscribers", "similar_checked_at", "searched_at", "fetched_at"];
const DEFAULT_LIMIT = 1000;   // what Supabase returned per request
const MAX_LIMIT = 10000;

const ok = (data, status = 200) => ({ status, data });
const fail = (status, message, code) => ({ status, data: { message, code: code || null } });

// ---------- telegram_channels: read this browser's own rows ----------
async function listChannels(userId, url, range) {
  const p = url.searchParams;
  const want = (p.get("select") || "*").split(",").map(s => s.trim()).filter(Boolean);
  const cols = want.includes("*") ? CHANNEL_COLS : want.filter(c => CHANNEL_COLS.includes(c));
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
  if (r) { offset = Number(r[1]); limit = Number(r[2]) - offset + 1; }
  limit = Math.min(Math.max(limit, 1), MAX_LIMIT);

  const res = await query(
    `select ${cols.join(", ")} from telegram.telegram_channels where user_id = $1 order by ${orderSql} limit ${limit} offset ${offset}`,
    [userId]
  );
  return ok(res.rows.map(row => ("id" in row ? { ...row, id: Number(row.id) } : row)));
}

// ---------- telegram_channels: plain insert (the extension's old fallback; duplicates skipped) ----------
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

// ---------- the database functions the extension calls ----------
const RPC = {
  async save_channels_if_new(userId, a) {
    const r = await query(`select telegram.save_channels_if_new($1::uuid, $2, $3, $4::jsonb) as r`,
      [userId, a.p_account ?? null, a.p_ad_title ?? null, JSON.stringify(a.p_channels ?? [])]);
    return r.rows[0].r;
  },
  async get_similar(userId, a) {
    const r = await query(`select telegram.get_similar($1, $2) as r`, [a.p_username ?? "", Number(a.p_max_age_days) || 30]);
    return r.rows[0].r;
  },
  async suggest_similar_channels(userId, a) {
    const arr = v => (Array.isArray(v) ? v.map(String) : []);
    const r = await query(`select * from telegram.suggest_similar_channels($1::text[], $2::text[], $3::text[], $4::int)`,
      [arr(a.seeds), arr(a.topic_words), arr(a.excluded), Number(a.max_results) || 100]);
    return r.rows.map(x => ({ ...x, score: x.score === null ? null : Number(x.score) }));
  },
  async save_similar(userId, a) {
    const r = await query(`select telegram.save_similar($1, $2::jsonb, $3, $4) as r`,
      [a.p_username ?? "", JSON.stringify(a.p_similar ?? []), a.p_level ?? null, a.p_seed ?? null]);
    return r.rows[0].r;
  }
};

export async function handleTg(req) {
  const userId = String(req?.userId || "");
  if (!UUID.test(userId)) return fail(401, "Missing or invalid user id", "bad_user");

  let url;
  try { url = new URL(String(req.path || ""), "http://x"); } catch { return fail(400, "Bad path"); }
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
