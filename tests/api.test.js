import { describe, it, expect, vi, beforeEach } from "vitest";
const dbMock = vi.hoisted(() => ({ configured: false, query: null }));
vi.mock("../api/_lib/db.js", () => ({
  dbConfigured: () => dbMock.configured,
  dbSchema: () => "bhw",
  T: t => `"bhw"."${t}"`,
  query: (...a) => dbMock.query(...a)
}));
import { callAI, parseJSON, checkAndCountUsage, aiConfig, fallbackModels } from "../api/_lib/ai.js";
import healthHandler from "../api/health.js";
import quickHandler from "../api/quick.js";
import analyzeHandler from "../api/analyze.js";
import { generationSystem, generationUser } from "../api/_lib/prompts.js";
import genHandler from "../api/generate.js";
import { extractXenForo } from "../api/fetch-thread.js";

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
const geminiReply = obj => json(200, { candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(obj) }] }, finishReason: "STOP" }], usageMetadata: { totalTokenCount: 10 } });
const geminiError = (status, statusText, message, details = []) => json(status, { error: { code: status, status: statusText, message, details } });
const quotaDetails = (quotaId, retry) => [
  { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaMetric: "generativelanguage.googleapis.com/generate_content_free_tier_requests", quotaId, quotaValue: "20" }] },
  ...(retry ? [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: retry }] : [])
];
const anthropicReply = obj => ({ ok: true, status: 200, json: async () => ({ content: [{ type: "text", text: "Here you go:\n" + JSON.stringify(obj) }] }), headers: new Map() });
function mockRes() { const r = { statusCode: 0, headers: {}, body: "" }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.end = b => { r.body = b; }; return r; }
const ENV = ["AI_FIRST_TRY_MS", "AI_TIMEOUT_MS", "GEMINI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY", "AI_PROVIDER", "AI_MODEL", "GEMINI_BASE_URL", "GEMINI_THINKING_BUDGET", "AI_DAILY_LIMIT"];
beforeEach(() => { vi.restoreAllMocks(); ENV.forEach(k => delete process.env[k]); process.env.GEMINI_FALLBACK_MODELS = "none"; dbMock.configured = false; dbMock.query = async () => ({ rows: [] }); });

describe("AI provider layer (Gemini default)", () => {
  it("defaults to Gemini 3.5 Flash", () => {
    expect(aiConfig()).toMatchObject({ provider: "gemini", model: "gemini-3.5-flash", modelSource: "default", keyEnv: "GEMINI_API_KEY", key: "" });
  });
  it("explains a missing Gemini key and never falls back to a paid provider", async () => {
    process.env.ANTHROPIC_API_KEY = "sk-ant-should-not-be-used"; process.env.OPENAI_API_KEY = "sk-should-not-be-used";
    const f = vi.spyOn(globalThis, "fetch");
    await expect(callAI({ system: "s", user: "u" })).rejects.toMatchObject({ status: 503, code: "no_key", message: expect.stringMatching(/GEMINI_API_KEY is not set/) });
    expect(f).not.toHaveBeenCalled();
  });
  it("works with only GEMINI_API_KEY: key in a header, system instruction, JSON mode", async () => {
    process.env.GEMINI_API_KEY = "AIza-test";
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiReply({ a: 1 }));
    expect(await callAI({ system: "SYS", user: "USER", maxTokens: 500, temperature: 0.3 })).toEqual({ a: 1 });
    const [url, opts] = f.mock.calls[0];
    expect(String(url)).toMatch(/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.5-flash:generateContent/);
    expect(String(url)).not.toMatch(/AIza-test/); // key is not in the URL
    const h = new Headers(opts.headers);
    expect(h.get("x-goog-api-key")).toBe("AIza-test");
    const body = JSON.parse(opts.body);
    expect(body.systemInstruction.parts[0].text).toBe("SYS");
    expect(body.contents[0].parts[0].text).toBe("USER");
    expect(body.generationConfig).toMatchObject({ responseMimeType: "application/json" });
    expect(body.generationConfig.temperature).toBeUndefined(); // Gemini 3: Google's default temperature
    expect(f.mock.calls.every(c => !/anthropic|openai/.test(String(c[0])))).toBe(true);
  });
  it("honours AI_MODEL", async () => {
    process.env.GEMINI_API_KEY = "k"; process.env.AI_MODEL = ' "models/gemini-2.5-pro" ';
    expect(aiConfig()).toMatchObject({ model: "gemini-2.5-pro", modelSource: "AI_MODEL" });
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiReply({ ok: 1 }));
    await callAI({ system: "s", user: "u" });
    expect(String(f.mock.calls[0][0])).toMatch(/models\/gemini-2\.5-pro:generateContent/);
  });
  it("reports an exhausted daily free quota clearly and does not retry", async () => {
    process.env.GEMINI_API_KEY = "k";
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiError(429, "RESOURCE_EXHAUSTED", "You exceeded your current quota", quotaDetails("GenerateRequestsPerDayPerProjectPerModel-FreeTier", "40s")));
    const e = await callAI({ system: "s", user: "u" }).catch(x => x);
    expect(e).toMatchObject({ status: 429, code: "quota_exhausted" });
    expect(e.message).toMatch(/free Gemini daily quota/);
    expect(e.message).toMatch(/midnight Pacific/);
    expect(e.message).toMatch(/will not switch to a paid/);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("waits and retries a short per-minute rate limit", async () => {
    process.env.GEMINI_API_KEY = "k";
    const f = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(geminiError(429, "RESOURCE_EXHAUSTED", "Quota exceeded", quotaDetails("GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "1s")))
      .mockResolvedValueOnce(geminiReply({ ok: true }));
    expect(await callAI({ system: "s", user: "u" })).toEqual({ ok: true });
    expect(f).toHaveBeenCalledTimes(2);
  }, 10000);
  it("returns a 'wait N seconds' error for a long per-minute rate limit", async () => {
    process.env.GEMINI_API_KEY = "k";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiError(429, "RESOURCE_EXHAUSTED", "Quota exceeded", quotaDetails("GenerateRequestsPerMinutePerProjectPerModel-FreeTier", "45.2s")));
    const e = await callAI({ system: "s", user: "u" }).catch(x => x);
    expect(e).toMatchObject({ status: 429, code: "rate_limited", retryAfter: 46 });
    expect(e.message).toMatch(/about 46 seconds/);
  });
  it("retries when Gemini is overloaded", async () => {
    process.env.GEMINI_API_KEY = "k";
    const f = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(geminiError(503, "UNAVAILABLE", "The model is overloaded"))
      .mockResolvedValueOnce(geminiReply({ ok: true }));
    expect(await callAI({ system: "s", user: "u" })).toEqual({ ok: true });
    expect(f).toHaveBeenCalledTimes(2);
  }, 10000);
  it("explains a bad key and an unavailable model", async () => {
    process.env.GEMINI_API_KEY = "bad";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(geminiError(400, "INVALID_ARGUMENT", "API key not valid. Please pass a valid API key.", [{ reason: "API_KEY_INVALID" }]));
    await expect(callAI({ system: "s", user: "u" })).rejects.toMatchObject({ code: "bad_key", message: expect.stringMatching(/GEMINI_API_KEY is not valid/) });
    process.env.AI_MODEL = "gemini-9";
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(geminiError(404, "NOT_FOUND", "models/gemini-9 is not found for API version v1beta"))
      .mockResolvedValueOnce(geminiError(404, "NOT_FOUND", "models/gemini-9 is not found for API version v1"))
      .mockResolvedValueOnce(json(200, { models: [
        { name: "models/gemini-2.5-flash-lite", supportedActions: ["generateContent"], supportedGenerationMethods: ["generateContent"] },
        { name: "models/gemini-2.5-flash-image", supportedActions: ["generateContent"], supportedGenerationMethods: ["generateContent"] },
        { name: "models/text-embedding-004", supportedActions: ["embedContent"], supportedGenerationMethods: ["embedContent"] }] }));
    const e = await callAI({ system: "s", user: "u" }).catch(x => x);
    expect(e).toMatchObject({ status: 400, code: "model_unavailable" });
    expect(e.message).toMatch(/404 for model "gemini-9"/);
    expect(e.message).toMatch(/AI_MODEL to "gemini-3\.5-flash"/);
    expect(e.message).toMatch(/Google said: "models\/gemini-9 is not found for API version v1beta"/);
    expect(e.message).toMatch(/Text models your key lists: gemini-2\.5-flash-lite\./);
  });
  it("explains a model Google retired for new users, with Google's suggestion", async () => {
    process.env.GEMINI_API_KEY = "k"; process.env.AI_MODEL = "gemini-2.5-flash-lite";
    const retired = "This model models/gemini-2.5-flash-lite is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite for the latest features and improvements.";
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(geminiError(404, "NOT_FOUND", retired))
      .mockResolvedValueOnce(geminiError(404, "NOT_FOUND", retired))
      .mockResolvedValueOnce(json(200, { models: [] }));
    const e = await callAI({ system: "s", user: "u" }).catch(x => x);
    expect(e.code).toBe("model_unavailable");
    expect(e.message).toMatch(/Google has retired "gemini-2\.5-flash-lite" for new users/);
    expect(e.message).toMatch(/AI_MODEL to "gemini-3\.5-flash-lite" \(Google's suggestion\) or "gemini-3\.5-flash"/);
  });
  it("retries a 404 on the other API version (v1beta -> v1) and remembers it", async () => {
    process.env.GEMINI_API_KEY = "k";
    const f = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(geminiError(404, "NOT_FOUND", "not found for API version v1beta"))
      .mockResolvedValueOnce(geminiReply({ ok: 1 }));
    expect(await callAI({ system: "s", user: "u" })).toEqual({ ok: 1 });
    expect(String(f.mock.calls[0][0])).toMatch(/\/v1beta\/models\//);
    expect(String(f.mock.calls[1][0])).toMatch(/\/v1\/models\//);
  });
  it("uses thinkingLevel for Gemini 3.x models", async () => {
    process.env.GEMINI_API_KEY = "k"; process.env.AI_MODEL = "gemini-3.5-flash";
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiReply({ ok: 1 }));
    await callAI({ system: "s", user: "u", maxTokens: 1000 });
    const cfg = JSON.parse(f.mock.calls[0][1].body).generationConfig;
    expect(cfg.thinkingConfig).toEqual({ thinkingLevel: "LOW" });
    expect(cfg.maxOutputTokens).toBe(5096);
  });
  it("still sends the chosen temperature to Gemini 2.5 models", async () => {
    process.env.GEMINI_API_KEY = "k"; process.env.AI_MODEL = "gemini-2.5-flash";
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiReply({ ok: 1 }));
    await callAI({ system: "s", user: "u", temperature: 0.3 });
    expect(JSON.parse(f.mock.calls[0][1].body).generationConfig.temperature).toBe(0.3);
  });
  it("stops a call that takes too long, with a clear message and no retry", async () => {
    process.env.GEMINI_API_KEY = "k"; process.env.AI_TIMEOUT_MS = "60";
    const f = vi.spyOn(globalThis, "fetch").mockImplementation((u, o) => new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(o.signal.reason))));
    const e = await callAI({ system: "s", user: "u", route: "generate" }).catch(x => x);
    expect(e).toMatchObject({ status: 504, code: "timeout" });
    expect(e.message).toMatch(/took too long/);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("switches to the backup free Gemini model when the main one is overloaded", async () => {
    process.env.GEMINI_API_KEY = "k"; delete process.env.GEMINI_FALLBACK_MODELS;
    const f = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(geminiError(503, "UNAVAILABLE", "The model is overloaded. Please try again later."))
      .mockResolvedValueOnce(geminiReply({ ok: 1 }));
    const out = await callAI({ system: "s", user: "u", route: "generate" });
    expect(out).toEqual({ ok: 1 });
    expect(String(f.mock.calls[0][0])).toMatch(/gemini-3\.5-flash:generateContent/);
    expect(String(f.mock.calls[1][0])).toMatch(/gemini-3\.1-flash-lite:generateContent/);
    expect(out._meta).toMatchObject({ model: "gemini-3.1-flash-lite", backupFor: "gemini-3.5-flash", reason: "overloaded" });
  });
  it("switches to the backup when the main model is too slow", async () => {
    process.env.GEMINI_API_KEY = "k"; delete process.env.GEMINI_FALLBACK_MODELS; process.env.AI_TIMEOUT_MS = "60000"; process.env.AI_FIRST_TRY_MS = "50";
    const f = vi.spyOn(globalThis, "fetch")
      .mockImplementationOnce((u, o) => new Promise((_, rej) => o.signal.addEventListener("abort", () => rej(o.signal.reason))))
      .mockResolvedValueOnce(geminiReply({ ok: 2 }));
    const out = await callAI({ system: "s", user: "u", route: "generate" });
    expect(out).toEqual({ ok: 2 });
    expect(out._meta).toMatchObject({ model: "gemini-3.1-flash-lite", reason: "timeout" });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("uses the backup model's own quota when the main model's daily quota is used up", async () => {
    process.env.GEMINI_API_KEY = "k"; delete process.env.GEMINI_FALLBACK_MODELS;
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(geminiError(429, "RESOURCE_EXHAUSTED", "quota", quotaDetails("GenerateRequestsPerDayPerProjectPerModel-FreeTier")))
      .mockResolvedValueOnce(geminiReply({ ok: 3 }));
    expect(await callAI({ system: "s", user: "u", route: "analyze" })).toEqual({ ok: 3 });
  });
  it("never uses a non-Gemini model as backup, and reports the main error when both fail", async () => {
    process.env.GEMINI_API_KEY = "k"; process.env.GEMINI_FALLBACK_MODELS = "gpt-4o, claude-sonnet-5-5, gemini-3.1-flash-lite";
    expect(fallbackModels(aiConfig())).toEqual(["gemini-3.1-flash-lite"]);
    const f = vi.spyOn(globalThis, "fetch").mockImplementation(async () => geminiError(503, "UNAVAILABLE", "overloaded"));
    const e = await callAI({ system: "s", user: "u", route: "generate" }).catch(x => x);
    expect(e.code).toBe("overloaded");
    expect(f.mock.calls.every(c => /generativelanguage/.test(String(c[0])))).toBe(true);
  }, 15000);
  it("explains a rejected AQ. auth key", async () => {
    process.env.GEMINI_API_KEY = "AQ.test";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiError(401, "UNAUTHENTICATED", "Request had invalid authentication credentials. Expected OAuth 2 access token"));
    await expect(callAI({ system: "s", user: "u" })).rejects.toMatchObject({ status: 401, code: "bad_key", message: expect.stringMatching(/Google rejected GEMINI_API_KEY/) });
  });
  it("explains a blocked / empty answer", async () => {
    process.env.GEMINI_API_KEY = "k";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(200, { promptFeedback: { blockReason: "SAFETY" }, candidates: [] }));
    await expect(callAI({ system: "s", user: "u" })).rejects.toMatchObject({ code: "blocked" });
  });
  it("still supports Claude when AI_PROVIDER=anthropic (modular)", async () => {
    process.env.AI_PROVIDER = "anthropic"; process.env.ANTHROPIC_API_KEY = "sk-ant-test";
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(anthropicReply({ a: 1 }));
    expect(await callAI({ system: "s", user: "u" })).toEqual({ a: 1 });
    expect(f.mock.calls[0][0]).toBe("https://api.anthropic.com/v1/messages");
  });
  it("anthropic selected without its key: no fallback to Gemini", async () => {
    process.env.AI_PROVIDER = "anthropic"; process.env.GEMINI_API_KEY = "k";
    await expect(callAI({ system: "s", user: "u" })).rejects.toThrow(/ANTHROPIC_API_KEY is not set/);
  });
  it("rejects an unknown provider", async () => {
    process.env.AI_PROVIDER = "mystery";
    await expect(callAI({ system: "s", user: "u" })).rejects.toThrow(/Unknown AI_PROVIDER/);
  });
  it("rejects non-JSON answers clearly", () => { expect(() => parseJSON("no json here")).toThrow(/valid JSON/); });
});

describe("/api/health", () => {
  it("reports provider and model but never the key", async () => {
    process.env.GEMINI_API_KEY = "AIza-secret";
    const res = mockRes();
    await healthHandler({ method: "GET" }, res);
    const out = JSON.parse(res.body);
    expect(out).toMatchObject({ ai: true, provider: "gemini", model: "gemini-3.5-flash", modelSource: "default", keyEnv: "GEMINI_API_KEY" });
    expect(res.body).not.toMatch(/AIza-secret/);
  });
});

describe("daily usage cap", () => {
  it("blocks when the limit is reached", async () => {
    process.env.GEMINI_API_KEY = "k"; process.env.AI_DAILY_LIMIT = "5";
    dbMock.configured = true;
    const calls = [];
    dbMock.query = async (sql, params) => { calls.push(sql); return { rows: [{ used: "5" }] }; };
    await expect(checkAndCountUsage("generate")).rejects.toMatchObject({ code: "app_limit" });
    expect(calls).toHaveLength(1); // counted, but nothing inserted
  });
  it("counts one request when under the limit", async () => {
    process.env.GEMINI_API_KEY = "k"; process.env.AI_DAILY_LIMIT = "5";
    dbMock.configured = true;
    const calls = [];
    dbMock.query = async (sql, params) => { calls.push([sql, params]); return { rows: [{ used: "2" }] }; };
    await expect(checkAndCountUsage("generate")).resolves.toBeUndefined();
    expect(calls[1][0]).toMatch(/insert into "bhw"\."ai_usage"/);
    expect(calls[1][1]).toEqual(["generate"]);
  });
  it("doesn't block when the usage table is missing or the database is down", async () => {
    process.env.GEMINI_API_KEY = "k";
    dbMock.configured = true;
    dbMock.query = async () => { throw Object.assign(new Error("relation does not exist"), { code: "no_tables" }); };
    await expect(checkAndCountUsage("generate")).resolves.toBeUndefined();
  });
  it("skips counting when no database is set up", async () => {
    process.env.GEMINI_API_KEY = "k";
    let called = false;
    dbMock.query = async () => { called = true; return { rows: [] }; };
    await expect(checkAndCountUsage("generate")).resolves.toBeUndefined();
    expect(called).toBe(false);
  });
  it("doesn't count usage when no key is set", async () => {
    dbMock.configured = true;
    let called = false;
    dbMock.query = async () => { called = true; return { rows: [] }; };
    await expect(checkAndCountUsage("generate")).rejects.toMatchObject({ code: "no_key" });
    expect(called).toBe(false);
  });
});

describe("generation prompt rules", () => {
  it("forbids copying, invented claims and other accounts' services", () => {
    const s = generationSystem();
    expect(s).toMatch(/ONLY the selected account/);
    expect(s).toMatch(/Never invent prices, results, statistics, guarantees/);
    expect(s).toMatch(/Do NOT reuse their wording/);
  });
  it("sends only analysis summaries, not raw competitor text", () => {
    const u = JSON.parse(generationUser({ account: { name: "A", theme: {} }, services: [{ name: "S" }], analyses: [{ mainService: "x", weaknesses: ["w"], rawText: "SECRET COMPETITOR TEXT" }] }));
    expect(JSON.stringify(u)).not.toMatch(/SECRET COMPETITOR TEXT/);
    expect(u.competitor_analyses[0].weaknesses).toEqual(["w"]);
  });
});

describe("/api/generate", () => {
  it("requires an account and services", async () => {
    const res = mockRes();
    await genHandler({ method: "POST", body: { account: { name: "A" }, services: [] } }, res);
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error).toMatch(/no services/);
  });
  it("returns blocks and graphics (Gemini)", async () => {
    process.env.GEMINI_API_KEY = "k";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiReply({ threadTitle: "T", blocks: [{ type: "heading", title: "H" }], graphics: [{ kind: "banner", headline: "X" }], notes: "n" }));
    const res = mockRes();
    await genHandler({ method: "POST", body: { account: { name: "A", theme: {} }, services: [{ name: "S" }] } }, res);
    expect(res.statusCode).toBe(200);
    const out = JSON.parse(res.body);
    expect(out.blocks[0].type).toBe("heading");
    expect(out.graphics[0].kind).toBe("banner");
  });
});

describe("/api/analyze and /api/quick on Gemini", () => {
  it("analyze passes quota errors to the browser with a code", async () => {
    process.env.GEMINI_API_KEY = "k";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiError(429, "RESOURCE_EXHAUSTED", "quota", quotaDetails("GenerateRequestsPerDayPerProjectPerModel-FreeTier")));
    const res = mockRes();
    await analyzeHandler({ method: "POST", body: { url: "https://www.blackhatworld.com/seo/x.1/", title: "T", text: "Some competitor text ".repeat(20) } }, res);
    expect(res.statusCode).toBe(429);
    expect(JSON.parse(res.body)).toMatchObject({ code: "quota_exhausted" });
  });
  it("quick generate runs on the server", async () => {
    process.env.GEMINI_API_KEY = "k";
    vi.spyOn(globalThis, "fetch").mockResolvedValue(geminiReply({ threadTitle: "Q", blocks: [{ type: "heading", title: "H" }, { type: "cta", title: "Buy" }] }));
    const res = mockRes();
    await quickHandler({ method: "POST", body: { form: { name: "Svc", desc: "Does things" }, acc: { name: "A" }, imageCount: 0 } }, res);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).blocks).toHaveLength(2);
  });
});

describe("XenForo page extraction", () => {
  it("reads title, first post and images", () => {
    const r = extractXenForo('<h1 class="p-title-value">My Thread</h1><article class="message"><div class="bbWrapper">Hi <img src="https://a/b.png" width="800" height="300"></div></article>', "u");
    expect(r.title).toBe("My Thread");
    expect(r.images[0]).toMatchObject({ width: 800, height: 300 });
    expect(r.metrics.images).toBe(1);
  });
});
