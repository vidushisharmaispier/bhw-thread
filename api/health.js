import { logAIConfig, handler, callAI } from "./_lib/ai.js";
// GET /api/health          -> provider/model/key presence (never the key)
// GET /api/health?probe=1  -> also makes ONE tiny real AI request (uses 1 request of quota) and reports the result
export default handler(async (body, req) => {
  const c = logAIConfig("health");
  const out = { ai: !!c.key && c.known, provider: c.provider, label: c.label, model: c.model, modelSource: c.modelSource, keyEnv: c.keyEnv };
  if (/[?&]probe=1\b/.test(req?.url || "") && out.ai) {
    try {
      await callAI({ system: 'Reply with JSON only.', user: 'Return {"ok":true}', maxTokens: 50, temperature: 0, route: "health-probe" });
      out.probe = { ok: true };
    } catch (e) { out.probe = { ok: false, code: e.code || null, error: e.message }; }
    if (c.provider === "gemini") out.apiVersion = (await import("./_lib/providers/gemini.js")).apiVersionInUse();
  }
  return out;
});
