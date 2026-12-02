// Server-side AI provider layer. Keys come from environment variables and never reach the browser.
//   AI_PROVIDER        gemini (default, free tier) | anthropic | openai
//   GEMINI_API_KEY     Google AI Studio key        (Vercel: Secret)
//   ANTHROPIC_API_KEY  only if AI_PROVIDER=anthropic
//   OPENAI_API_KEY     only if AI_PROVIDER=openai
//   AI_MODEL           optional model override (Gemini default: gemini-3.5-flash)
//   AI_DAILY_LIMIT     app-wide cap on AI requests per 24h (default 60, 0 = unlimited)
// The selected provider is the ONLY one used. There is never a silent fallback to another (paid) provider.
import * as gemini from "./providers/gemini.js";
import * as anthropic from "./providers/anthropic.js";
import * as openai from "./providers/openai.js";

export const PROVIDERS = { gemini, anthropic, openai };

// Same logic on Vercel and in local dev: both read process.env (local dev loads .env into process.env in vite.config.js).
// Values are cleaned so a pasted `"gemini-2.5-flash-lite"` or `models/gemini-2.5-flash-lite` still works.
const clean = v => String(v ?? "").trim().replace(/^["']|["']$/g, "").trim();
export function aiConfig() {
  const provider = clean(process.env.AI_PROVIDER).toLowerCase() || "gemini";
  const p = PROVIDERS[provider];
  if (!p) return { provider, known: false, key: "", model: "", modelSource: "", keyEnv: "", label: provider };
  const envModel = clean(process.env.AI_MODEL).replace(/^models\//, "");
  return { provider, known: true, key: clean(process.env[p.keyEnv]), model: envModel || p.defaultModel, modelSource: envModel ? "AI_MODEL" : "default", keyEnv: p.keyEnv, label: p.label };
}

// Safe diagnostic line for the server logs (Vercel → Logs, or the npm run dev terminal). Never prints the key.
export function logAIConfig(route) {
  const c = aiConfig();
  console.log(`[ai] route=${route || "-"} provider=${c.provider} model=${c.model || "-"} (from ${c.modelSource || "-"}) ${c.keyEnv || "key"}=${c.key ? "set" : "MISSING"} env=${process.env.VERCEL ? "vercel" : "local"}`);
  return c;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Total time budget per route, kept under the Vercel function limit in vercel.json (Hobby allows up to 300s).
// Gemini's response time varies a lot (the same request can take 40s or 2+ minutes), so the budget is generous.
const TIMEOUTS = { generate: 270000, analyze: 180000, quick: 180000, regenerate: 105000, "health-probe": 25000 };
// How much the model "thinks" before writing. Writing copy needs little; analysis gets a bit more.
// Minimal thinking is the biggest speed win. Override for every route with GEMINI_THINKING_LEVEL.
const THINKING = { generate: "MINIMAL", quick: "MINIMAL", regenerate: "MINIMAL", analyze: "LOW", "health-probe": "MINIMAL" };
// Backup FREE Gemini models, tried in order when the main model is overloaded, out of quota, unavailable or too slow.
// Only for AI_PROVIDER=gemini, and only Gemini models: never a paid provider. Set GEMINI_FALLBACK_MODELS=none to turn off.
export function fallbackModels(cfg) {
  if (cfg.provider !== "gemini") return [];
  const raw = (process.env.GEMINI_FALLBACK_MODELS ?? "gemini-3.1-flash-lite").trim();
  if (!raw || /^(none|off|false|0)$/i.test(raw)) return [];
  return raw.split(",").map(m => m.trim().replace(/^models\//, "")).filter(m => /^gemini-/.test(m) && m !== cfg.model);
}
// How long the main model may take before we try the backup (the backup then gets the rest of the budget).
const FIRST_TRY = { generate: 100000, analyze: 80000, quick: 80000, regenerate: 45000, "health-probe": 12000 };
const SWITCH_ON = new Set(["overloaded", "timeout", "model_unavailable", "quota_exhausted", "rate_limited", "empty", "max_tokens", "stopped"]);

export async function callAI({ system, user, maxTokens = 8000, temperature = 0.8, thinking, route }) {
  const timeoutMs = Number(process.env.AI_TIMEOUT_MS) || TIMEOUTS[route] || 60000;
  const cfg = aiConfig();
  if (!cfg.known) throw httpError(500, `Unknown AI_PROVIDER "${cfg.provider}". Use gemini, anthropic or openai`, "bad_provider");
  if (!cfg.key) throw httpError(503, `${cfg.keyEnv} is not set. Add it in Vercel → Settings → Environment Variables (type Secret), then redeploy`, "no_key");
  const p = PROVIDERS[cfg.provider];
  logAIConfig(route);
  const models = [cfg.model, ...fallbackModels(cfg)];
  const deadline = Date.now() + timeoutMs; // one budget shared by all models and retries
  let lastErr, firstErr;
  for (let mi = 0; mi < models.length; mi++) {
    const model = models[mi], isLast = mi === models.length - 1;
    if (mi > 0) console.warn(`[ai] route=${route} switching to backup model ${model} (${models[mi - 1]}: ${lastErr?.code || "error"})`);
    for (let attempt = 0; attempt < (isLast ? 3 : 1); attempt++) {
      try {
        const left = deadline - Date.now();
        if ((attempt > 0 || mi > 0) && left < 15000) throw httpError(504, `${cfg.label} (${model}) took too long and was stopped. Google's servers are probably busy right now: please try again in a minute.`, "timeout");
        const budget = isLast || left < 45000 ? left : Math.min(left - 30000, Number(process.env.AI_FIRST_TRY_MS) || FIRST_TRY[route] || 60000);
        const r = await p.generate({ key: cfg.key, model, system, user, maxTokens, temperature, thinking: thinking ?? THINKING[route], timeoutMs: budget });
        const text = typeof r === "string" ? r : r?.text;
        if (!text) throw httpError(502, `${cfg.label} returned an empty answer`, "empty");
        const out = parseJSON(text);
        const meta = { ...(r?.meta || {}), model, ...(mi > 0 ? { backupFor: cfg.model, reason: firstErr?.code || null } : {}) };
        if (out && typeof out === "object") Object.defineProperty(out, "_meta", { value: meta, enumerable: false });
        return out;
      } catch (e) {
        let c;
        if (e.app) c = { status: e.status, message: e.message, code: e.code, retryAfter: e.retryAfter };
        else if (e.code && e.status && !e.providerBody && e.name !== "ApiError") c = { status: e.status, message: e.message, code: e.code };
        else c = p.classifyError(e, model);
        if (!c) c = { status: 502, message: `${cfg.label} request failed: ${e.message}`, code: "network" };
        if (c.code === "model_unavailable" && isLast && p.availableModels) {
          const list = await p.availableModels(cfg.key);
          if (list?.length) c.message += ` Text models your key lists: ${list.slice(0, 12).join(", ")}.`;
          else if (list && !list.length) c.message += " Your key can't list any Gemini text models: check that the key is from Google AI Studio (aistudio.google.com/apikey).";
          console.error(`[ai] model_unavailable model=${model} available=${list ? list.join(",") : "unknown"}`);
        }
        lastErr = httpError(c.status, c.message, c.code, c.retryAfter);
        if (!firstErr) firstErr = lastErr;
        if (!isLast && SWITCH_ON.has(c.code) && deadline - Date.now() > 20000) break; // try the backup model
        if (!isLast) throw (firstErr.code === "timeout" ? lastErr : firstErr);
        // last model: retry only short waits (overload, or a per-minute limit that clears within 20s). Daily quota: never.
        const wait = c.code === "overloaded" ? 1500 * (attempt + 1) : (c.code === "rate_limited" && c.retryAfter && c.retryAfter <= 20 ? c.retryAfter * 1000 + 300 : 0);
        if (c.code === "timeout" || e.app && c.code !== "empty" || !wait || attempt === 2 || deadline - Date.now() < wait + 30000) {
          // both failed for the same reason: report the main model's error (clearer); otherwise the backup's
          throw mi > 0 && firstErr && firstErr.code === lastErr.code ? firstErr : lastErr;
        }
        await sleep(wait);
      }
    }
  }
  throw lastErr;
}

export function parseJSON(text) {
  const s = text.indexOf("{"), e = text.lastIndexOf("}");
  if (s < 0 || e < 0) throw httpError(502, "The AI answer wasn't valid JSON");
  try { return JSON.parse(text.slice(s, e + 1)); }
  catch { throw httpError(502, "The AI answer wasn't valid JSON. Try again"); }
}

export function httpError(status, message, code, retryAfter) { const e = new Error(message); e.status = status; e.app = true; if (code) e.code = code; if (retryAfter) e.retryAfter = retryAfter; return e; }

// ---------- daily usage cap (protects your AI bill, since the app has no login) ----------
function supa() {
  const url = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "";
  return url && key ? { url, key } : null;
}
export async function checkAndCountUsage(kind) {
  const cfg = aiConfig(); // fail fast (and don't count usage) when the selected provider has no key
  if (!cfg.known) throw httpError(500, `Unknown AI_PROVIDER "${cfg.provider}". Use gemini, anthropic or openai`, "bad_provider");
  if (!cfg.key) throw httpError(503, `${cfg.keyEnv} is not set. Add it in Vercel → Settings → Environment Variables (type Secret), then redeploy`, "no_key");
  const limit = Number(process.env.AI_DAILY_LIMIT ?? 60);
  const db = supa();
  if (!db || !limit) return;
  const headers = { apikey: db.key, "Content-Type": "application/json" };
  if (db.key.startsWith("eyJ")) headers.Authorization = `Bearer ${db.key}`;
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  try {
    const r = await fetch(`${db.url}/rest/v1/ai_usage?select=id&created_at=gte.${encodeURIComponent(since)}`, { method: "HEAD", headers: { ...headers, Prefer: "count=exact" } });
    if (r.ok) {
      const used = Number((r.headers.get("content-range") || "*/0").split("/")[1]) || 0;
      if (used >= limit) throw httpError(429, `This app's own daily AI limit is reached (${limit} requests in 24 hours). Raise AI_DAILY_LIMIT in Vercel if you need more`, "app_limit");
    }
    await fetch(`${db.url}/rest/v1/ai_usage`, { method: "POST", headers: { ...headers, Prefer: "return=minimal" }, body: JSON.stringify({ kind }) });
  } catch (e) { if (e.status === 429) throw e; /* usage table missing or DB down: don't block */ }
}

// ---------- tiny helpers for Vercel-style handlers ----------
export async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}
export function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(obj));
}
export function handler(fn) {
  return async (req, res) => {
    if (req.method !== "POST" && req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
    try { send(res, 200, await fn(req.method === "POST" ? await readBody(req) : {}, req)); }
    catch (e) { console.error(e); send(res, e.status || 500, { error: e.message || "Server error", code: e.code || null, retryAfter: e.retryAfter || null }); }
  };
}
