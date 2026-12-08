// The fixed list of database actions the app may use. Shared by /api/db (Vercel / npm run dev)
// and the droplet database service (server/db-server.mjs). Callers never send SQL.
import { httpError } from "./http.js";
import { query, T, dbSchema } from "./db.js";


const THREAD_COLS = ["id", "account_slot", "account_name", "title", "thread_title", "is_template", "status", "blocks", "bbcode", "created_at", "updated_at"];
const COMPETITOR_COLS = ["url", "url_normalized", "site", "title", "status", "error", "raw_content", "analysis"];
const IMAGE_COLS = ["account_slot", "kind", "instructions", "spec", "url"];
const JSON_COLS = new Set(["blocks", "data", "raw_content", "analysis", "spec"]);

// jsonb values are sent as JSON text (the driver would turn JS arrays into Postgres arrays)
const val = (col, v) => (v === undefined ? null : JSON_COLS.has(col) && v !== null ? JSON.stringify(v) : v);
const pick = (row, cols) => cols.filter(c => row && row[c] !== undefined);
const need = (v, what) => { if (v === undefined || v === null || v === "") throw httpError(400, `Missing ${what}`, "bad_request"); return v; };
const one = res => res.rows[0] || null;

function insertSql(table, row, cols) {
  if (!cols.length) throw httpError(400, "Nothing to save", "bad_request");
  const ph = cols.map((_, i) => `$${i + 1}`).join(", ");
  return { text: `insert into ${T(table)} (${cols.join(", ")}) values (${ph}) returning *`, values: cols.map(c => val(c, row[c])) };
}

const actions = {
  // ---------- saved threads ----------
  async listThreads() {
    return (await query(`select * from ${T("bhw_threads")} order by updated_at desc nulls last limit 500`)).rows;
  },
  async upsertThread({ row }) {
    need(row?.id, "thread id");
    const now = new Date().toISOString();
    const r = { ...row, status: row.status || "draft", is_template: !!row.is_template, blocks: row.blocks ?? [], created_at: row.created_at || now, updated_at: row.updated_at || now };
    const cols = THREAD_COLS;
    const ph = cols.map((_, i) => `$${i + 1}`).join(", ");
    const updates = cols.filter(c => c !== "id").map(c => `${c} = excluded.${c}`).join(", ");
    await query(`insert into ${T("bhw_threads")} (${cols.join(", ")}) values (${ph}) on conflict (id) do update set ${updates}`, cols.map(c => val(c, r[c])));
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
      [slot, val("data", data ?? {}), updatedAt || new Date().toISOString()]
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
    need(row?.url, "url"); need(row?.url_normalized, "normalized url");
    const q = insertSql("competitor_threads", row, pick(row, COMPETITOR_COLS));
    return one(await query(q.text, q.values));
  },
  async updateCompetitor({ id, patch }) {
    need(id, "competitor id");
    const cols = pick(patch, COMPETITOR_COLS);
    const sets = cols.map((c, i) => `${c} = $${i + 2}`).concat("updated_at = now()").join(", ");
    const r = one(await query(`update ${T("competitor_threads")} set ${sets} where id = $1 returning *`, [id, ...cols.map(c => val(c, patch[c]))]));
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
  // Rows with kind = 'hidden' mark images removed from the image library (the files themselves stay, so
  // threads already posted with them keep working). They're always returned, outside the limit.
  async listImages({ accountSlot, limit }) {
    const has = accountSlot !== undefined && accountSlot !== null && accountSlot !== "";
    const n = Math.min(300, Math.max(1, Number(limit) || 60)); // image library asks for more; older callers get 60
    const rows = (await query(
      `select * from ${T("bhw_images")} where kind is distinct from 'hidden' ${has ? "and account_slot = $1" : ""} order by created_at desc limit ${n}`,
      has ? [accountSlot] : []
    )).rows;
    const hidden = (await query(`select * from ${T("bhw_images")} where kind = 'hidden' order by created_at desc limit 2000`)).rows;
    return [...rows, ...hidden];
  },
  // Remove an image from the library: drops its rows and leaves one 'hidden' marker
  async hideImage({ url }) {
    const u = String(need(url, "image url")).trim();
    await query(`delete from ${T("bhw_images")} where url = $1`, [u]);
    return one(await query(`insert into ${T("bhw_images")} (kind, url) values ('hidden', $1) returning *`, [u]));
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

export const DB_ACTIONS = Object.keys(actions);

export async function runAction(body) {
  const fn = Object.prototype.hasOwnProperty.call(actions, body?.action) ? actions[body.action] : null;
  if (!fn) throw httpError(400, `Unknown database action "${body?.action}"`, "bad_action");
  return fn(body);
}
