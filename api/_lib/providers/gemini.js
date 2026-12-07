// Google Gemini via the official Google GenAI SDK (@google/genai). Free tier friendly.
import { GoogleGenAI, ApiError } from "@google/genai";

export const id = "gemini";
export const keyEnv = "GEMINI_API_KEY";
// gemini-2.5-* models are "no longer available to new users" (Google, Dec 2026); 3.5 Flash is on the free tier.
export const defaultModel = "gemini-3.5-flash";
export const label = "Google Gemini";

// API version: Google's docs use v1beta for the Gemini Developer API (system instructions, JSON mode, thinking).
// This SDK release defaults to v1, so we set it explicitly. Override with GEMINI_API_VERSION if ever needed.
const PRIMARY_VERSION = () => (process.env.GEMINI_API_VERSION || "v1beta").trim();
let workingVersion = null; // remembered after a successful call in this server instance
const clients = new Map();
function getClient(key, apiVersion = workingVersion || PRIMARY_VERSION()) {
  const id = key + "|" + apiVersion;
  if (!clients.has(id)) {
    if (clients.size > 6) clients.clear();
    // GEMINI_BASE_URL is only for local testing against a mock server
    clients.set(id, new GoogleGenAI({ apiKey: key, httpOptions: { apiVersion, ...(process.env.GEMINI_BASE_URL ? { baseUrl: process.env.GEMINI_BASE_URL } : {}) } }));
  }
  return clients.get(id);
}
export const apiVersionInUse = () => workingVersion || PRIMARY_VERSION();

// Thinking settings differ by model family: 2.5 uses a token budget, 3.x uses a level.
// `thinking` may be a level ("MINIMAL" | "LOW" | "MEDIUM" | "HIGH") chosen per route, or a 2.5 token budget.
function thinkingFor(model, thinking) {
  const lvl = typeof thinking === "string" ? thinking.toUpperCase() : "";
  if (/^gemini-2\.5/.test(model)) {
    const budget = Number.isFinite(thinking) ? thinking : lvl === "MINIMAL" ? 0 : Number(process.env.GEMINI_THINKING_BUDGET ?? 1024);
    return { cfg: { thinkingConfig: { thinkingBudget: budget } }, extra: Math.max(0, budget) };
  }
  if (/^gemini-[3-9]/.test(model)) {
    const level = (process.env.GEMINI_THINKING_LEVEL || lvl || "LOW").trim().toUpperCase();
    return { cfg: { thinkingConfig: { thinkingLevel: level } }, extra: level === "MINIMAL" ? 1024 : level === "LOW" ? 4096 : 12000 };
  }
  return { cfg: {}, extra: 0 };
}

// Returns the model's text. Errors are normalised by classifyError below.
export const canReadUrls = true;
export async function generate({ key, model, system, user, maxTokens, temperature, thinking, timeoutMs, readUrls }) {
  const t = thinkingFor(model, thinking);
  // Gemini 3+: Google strongly recommends the default temperature (1.0); lower values can make it loop.
  const isGen3 = /^gemini-[3-9]/.test(model);
  const config = { systemInstruction: system, responseMimeType: "application/json", maxOutputTokens: maxTokens + t.extra, ...t.cfg };
  if (!isGen3 && Number.isFinite(temperature)) config.temperature = temperature;
  if (timeoutMs) config.abortSignal = AbortSignal.timeout(timeoutMs);
  // Let Gemini open web pages itself (Google's URL context tool). JSON mode can't be combined with tools, so the prompt asks for JSON.
  if (readUrls?.length) { config.tools = [{ urlContext: {} }]; delete config.responseMimeType; }
  const request = { model, contents: [{ role: "user", parts: [{ text: user }] }], config };
  const started = Date.now();
  const first = apiVersionInUse();
  let res;
  try {
    try { res = await getClient(key, first).models.generateContent(request); }
    catch (e0) {
      // a model that doesn't support the requested thinking level: fall back to LOW once
      if (e0?.status === 400 && /thinking/i.test(googleMessage(e0)) && request.config.thinkingConfig?.thinkingLevel && request.config.thinkingConfig.thinkingLevel !== "LOW") {
        console.warn(`[ai] ${model} rejected thinkingLevel=${request.config.thinkingConfig.thinkingLevel}; using LOW`);
        request.config.thinkingConfig = { thinkingLevel: "LOW" };
        res = await getClient(key, first).models.generateContent(request);
      } else throw e0;
    }
  } catch (e) {
    // A 404 can mean "not served on this API version" rather than "no such model": try the other version once.
    if (e?.status !== 404) throw e;
    const other = first === "v1beta" ? "v1" : "v1beta";
    console.warn(`[ai] gemini 404 on ${first} for ${model}; retrying on ${other}. Google said: ${googleMessage(e)}`);
    try { res = await getClient(key, other).models.generateContent(request); workingVersion = other; }
    catch (e2) { if (e2?.status === 404) { e.otherVersionMessage = googleMessage(e2); throw e; } throw e2; }
  }
  if (!workingVersion) workingVersion = first;
  const u = res.usageMetadata || {};
  const meta = { model, ms: Date.now() - started, thinking: request.config.thinkingConfig || null, finish: res.candidates?.[0]?.finishReason || null,
    tokens: { input: u.promptTokenCount ?? null, thinking: u.thoughtsTokenCount ?? 0, output: u.candidatesTokenCount ?? null } };
  console.log(`[ai] gemini done model=${model} ms=${meta.ms} thinking=${JSON.stringify(meta.thinking)} finish=${meta.finish} tokens(in/think/out)=${meta.tokens.input}/${meta.tokens.thinking}/${meta.tokens.output}`);
  if (readUrls?.length) {
    const urls = res.candidates?.[0]?.urlContextMetadata?.urlMetadata || [];
    meta.urls = urls.map(u => ({ url: u.retrievedUrl, status: String(u.urlRetrievalStatus || "").replace("URL_RETRIEVAL_STATUS_", "") }));
    console.log(`[ai] url context: ${JSON.stringify(meta.urls)}`);
    if (urls.length && !urls.some(u => /SUCCESS/.test(u.urlRetrievalStatus || ""))) {
      const st = meta.urls[0]?.status || "ERROR";
      throw Object.assign(new Error(st === "PAYWALL" ? "Google couldn't open that page: it needs a login." : st === "UNSAFE" ? "Google refused to open that page (flagged as unsafe)." : "Google couldn't open that page (the site blocked it)."), { status: 422, code: "url_unreadable" });
    }
  }
  const text = res.text;
  if (text) return { text, meta };
  const block = res.promptFeedback?.blockReason;
  const finish = res.candidates?.[0]?.finishReason;
  if (block) throw Object.assign(new Error(`Gemini refused the request (${block}). Try rephrasing the content`), { status: 422, code: "blocked" });
  if (finish === "MAX_TOKENS") throw Object.assign(new Error("Gemini ran out of output space before finishing. Try again, or set GEMINI_THINKING_BUDGET lower"), { status: 502, code: "max_tokens" });
  if (finish && finish !== "STOP") throw Object.assign(new Error(`Gemini stopped early (${finish}). Try again`), { status: 502, code: "stopped" });
  throw Object.assign(new Error("Gemini returned an empty answer"), { status: 502, code: "empty" });
}

// Models this key can call with generateContent (used only to explain a model-unavailable error).
// Listing models does not use the generate quota. Never throws.
export async function availableModels(key) {
  try {
    const out = [];
    const pager = await getClient(key).models.list({ config: { pageSize: 100 } });
    for await (const m of pager) {
      const name = String(m.name || "").replace(/^models\//, "");
      if ((m.supportedActions || []).includes("generateContent") && /^gemini-/.test(name) && !/image|tts|audio|live|embedding|vision|banana|omni/i.test(name)) out.push(name);
      if (out.length >= 40) break;
    }
    return out;
  } catch { return null; }
}

export function googleMessage(e) {
  try { const b = JSON.parse(e.message); return String(b?.error?.message || e.message).slice(0, 300); } catch { return String(e?.message || e).slice(0, 300); }
}

// Turn SDK errors into clear, actionable messages (quota vs rate limit vs bad key …)
export function classifyError(e, model) {
  if (e?.name === "TimeoutError" || e?.name === "AbortError" || /aborted|timed? ?out/i.test(String(e?.message || "")) && !e?.status) {
    return { status: 504, code: "timeout", message: `Gemini (${model}) took too long and was stopped. Google's servers are probably busy right now: please try again in a minute. If it keeps happening, untick a few graphics or shorten the instructions.` };
  }
  if (!(e instanceof ApiError) && !e?.status) return null;
  const status = e.status;
  let body = {};
  try { body = JSON.parse(e.message); } catch {}
  const err = body.error || {};
  const details = Array.isArray(err.details) ? err.details : [];
  const violations = details.flatMap(d => d.violations || []);
  const quotaIds = violations.map(v => `${v.quotaId || ""} ${v.quotaMetric || ""}`).join(" ");
  const retryInfo = details.find(d => String(d["@type"] || "").includes("RetryInfo"));
  const retryAfter = retryInfo?.retryDelay ? Math.ceil(parseFloat(retryInfo.retryDelay)) : null;
  const limit = violations.find(v => v.quotaValue)?.quotaValue;
  const msg = String(err.message || e.message || "");

  if (status === 429) {
    const daily = /PerDay/i.test(quotaIds) || /per day|daily/i.test(msg);
    const free = /FreeTier|free_tier/i.test(quotaIds + msg);
    if (daily) {
      return {
        status: 429, code: "quota_exhausted", retryAfter,
        message: `${free ? "Your free" : "Your"} Gemini daily quota for ${model} is used up${limit ? ` (${limit} requests/day)` : ""}. It resets at midnight Pacific time (about 1:30 PM India time). The app will not switch to a paid AI provider. Wait for the reset, or set AI_MODEL to another free model in Vercel (each model has its own daily quota).`
      };
    }
    return {
      status: 429, code: "rate_limited", retryAfter,
      message: `Gemini's free rate limit was hit (too many requests per minute${limit ? `, limit ${limit}` : ""}). Wait ${retryAfter ? `about ${retryAfter} seconds` : "a minute"} and try again.`
    };
  }
  if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(msg)) return { status: 401, code: "bad_key", message: "GEMINI_API_KEY is not valid. Create a key in Google AI Studio and update it in Vercel" };
  if (status === 401 || /invalid authentication credentials|ACCESS_TOKEN_TYPE_UNSUPPORTED/i.test(msg)) return { status: 401, code: "bad_key", message: "Google rejected GEMINI_API_KEY. Copy the full key again from Google AI Studio (aistudio.google.com/apikey; new keys start with AQ.), paste it in Vercel with no spaces or quotes, then redeploy" };
  if (status === 403) return { status: 403, code: "forbidden", message: `Gemini refused this key (${msg.slice(0, 160)}). Check the key in Google AI Studio` };
  if (status === 404) {
    const suggested = (msg.match(/use models\/([\w.-]+)/) || [])[1];
    const retired = /no longer available/i.test(msg);
    return { status: 400, code: "model_unavailable", message:
      `${retired ? `Google has retired "${model}" for new users` : `Gemini returned 404 for model "${model}" (tried API v1beta and v1)`}. Google said: "${msg.slice(0, 400)}". ` +
      `Fix: set AI_MODEL to ${suggested ? `"${suggested}" (Google's suggestion) or ` : ""}"gemini-3.5-flash" in .env (local) and Vercel → Settings → Environment Variables, then restart / redeploy. Check with /api/health?probe=1.` };
  }
  if (status === 400 && /location is not supported|User location/i.test(msg)) return { status: 400, code: "region", message: "The Gemini API isn't available from this server's region" };
  if (status >= 500) return { status: 503, code: "overloaded", retryable: true, message: "Gemini is temporarily overloaded. Please try again in a moment" };
  return { status: status >= 400 && status < 500 ? status : 502, code: "provider_error", message: `Gemini error (${status}): ${msg.slice(0, 200)}` };
}
