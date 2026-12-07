import { describe, it, expect, beforeEach, vi } from "vitest";
import analyzeHandler from "../api/analyze.js";

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json" } });
const reply = (obj, urlStatus = "URL_RETRIEVAL_STATUS_SUCCESS") => json(200, { candidates: [{ content: { role: "model", parts: [{ text: "```json\n" + JSON.stringify(obj) + "\n```" }] }, finishReason: "STOP",
  urlContextMetadata: { urlMetadata: [{ retrievedUrl: "https://www.blackhatworld.com/seo/x.123/", urlRetrievalStatus: urlStatus }] } }] });
function res() { const r = { statusCode: 0, headers: {}, body: "" }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.end = b => { r.body = b; }; return r; }
const URL = "https://www.blackhatworld.com/seo/x.123/";

beforeEach(() => { vi.restoreAllMocks(); for (const k of ["GEMINI_API_KEY", "AI_PROVIDER", "AI_MODEL", "GEMINI_FALLBACK_MODELS", "VITE_SUPABASE_URL", "DB_PROXY_URL", "DATABASE_URL"]) delete process.env[k]; process.env.GEMINI_API_KEY = "k"; process.env.GEMINI_FALLBACK_MODELS = "none"; });

describe("analyze a competitor from just its URL (Gemini URL tool)", () => {
  it("asks Gemini to open the URL and returns the analysis", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(reply({ postFound: true, title: "Reddit service", mainService: "Reddit posting", structure: [{ section: "Hero", purpose: "x" }], weaknesses: ["no FAQ"], keyPhrases: ["we post in the best subreddits for you"], outline: ["banner", "price table"] }));
    const r = res();
    await analyzeHandler({ method: "POST", body: { url: URL } }, r);
    expect(r.statusCode).toBe(200);
    const out = JSON.parse(r.body);
    expect(out.via).toBe("url");
    expect(out.analysis).toMatchObject({ mainService: "Reddit posting", weaknesses: ["no FAQ"], outline: ["banner", "price table"] });
    expect(out.analysis.keyPhrases).toBeUndefined();               // only for the originality check
    expect(out.raw.text).toContain("we post in the best subreddits");
    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(body.tools).toEqual([{ urlContext: {} }]);
    expect(body.generationConfig.responseMimeType).toBeUndefined();
    expect(body.contents[0].parts[0].text).toContain(URL);
  });
  it("explains when Google can't open the page", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reply({}, "URL_RETRIEVAL_STATUS_ERROR"));
    const r = res();
    await analyzeHandler({ method: "POST", body: { url: URL } }, r);
    expect(r.statusCode).toBe(422);
    expect(JSON.parse(r.body)).toMatchObject({ code: "url_unreadable" });
  });
  it("explains when the page was a bot check", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(reply({ postFound: false }));
    const r = res();
    await analyzeHandler({ method: "POST", body: { url: URL } }, r);
    expect(r.statusCode).toBe(422);
    expect(JSON.parse(r.body).error).toMatch(/Send to BHW Builder/);
  });
  it("rejects a non-URL", async () => {
    const r = res();
    await analyzeHandler({ method: "POST", body: { url: "nope" } }, r);
    expect(r.statusCode).toBe(400);
  });
  it("non-Gemini providers say they can't read URLs", async () => {
    process.env.AI_PROVIDER = "openai"; process.env.OPENAI_API_KEY = "sk";
    const f = vi.spyOn(globalThis, "fetch");
    const r = res();
    await analyzeHandler({ method: "POST", body: { url: URL } }, r);
    expect(r.statusCode).toBe(422);
    expect(f).not.toHaveBeenCalled();
    delete process.env.OPENAI_API_KEY;
  });
});
