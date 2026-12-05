import { logAIConfig, handler, callAI } from "./_lib/ai.js";
import { dbConfigured, dbSchema, query, T } from "./_lib/db.js";
// GET /api/health          -> provider/model/key presence (never the key), and whether DATABASE_URL is set
// GET /api/health?probe=1  -> also makes ONE tiny real AI request (uses 1 request of quota) and one database query, and reports the results
export default handler(async (body, req) => {
  const c = logAIConfig("health");
  const out = { ai: !!c.key && c.known, provider: c.provider, label: c.label, model: c.model, modelSource: c.modelSource, keyEnv: c.keyEnv, db: dbConfigured() };
  const probe = /[?&]probe=1\b/.test(req?.url || "");
  if (probe && out.ai) {
    try {
      await callAI({ system: 'Reply with JSON only.', user: 'Return {"ok":true}', maxTokens: 50, temperature: 0, route: "health-probe" });
      out.probe = { ok: true };
    } catch (e) { out.probe = { ok: false, code: e.code || null, error: e.message }; }
    if (c.provider === "gemini") out.apiVersion = (await import("./_lib/providers/gemini.js")).apiVersionInUse();
  }
  if (probe && out.db) {
    try {
      const r = await query(`select count(*) as threads from ${T("bhw_threads")}`);
      out.dbProbe = { ok: true, schema: dbSchema(), threads: Number(r.rows[0].threads) };
    } catch (e) { out.dbProbe = { ok: false, code: e.code || null, error: e.message }; }
  }
  return out;
});
