import { callAI, checkAndCountUsage, handler, httpError } from "./_lib/ai.js";
import { ANALYSIS_SYSTEM, ANALYSIS_URL_SYSTEM, analysisUser, analysisUrlUser } from "./_lib/prompts.js";

// POST { url, title, text, html, metrics } -> { analysis }
// POST { url } only (no content) -> Gemini opens the thread itself and analyzes it -> { analysis, title, raw, via: "url" }
export default handler(async body => {
  if (!body.text && !body.html) {
    if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(body.url || "")) throw httpError(400, "No thread content or URL to analyze");
    await checkAndCountUsage("analyze");
    const a = await callAI({ system: ANALYSIS_URL_SYSTEM, user: analysisUrlUser(body.url), maxTokens: 5000, temperature: 0.3, route: "read-url", readUrls: [body.url] });
    if (a.postFound === false || (!a.mainService && !(a.structure || []).length)) {
      throw httpError(422, "Google opened the page but couldn't see the thread (BHW showed a bot check or login wall). Use the \"Send to BHW Builder\" button or paste the thread content.", "url_unreadable");
    }
    const { keyPhrases = [], outline = [], postFound, ...analysis } = a;
    if (outline.length) analysis.outline = outline;
    // key phrases only feed the originality check (never the writer)
    return { analysis, title: a.title || "", via: "url", raw: { title: a.title || "", text: keyPhrases.join(". "), html: "", images: [], metrics: { viaUrl: true } } };
  }
  await checkAndCountUsage("analyze");
  const analysis = await callAI({ system: ANALYSIS_SYSTEM, user: analysisUser(body), maxTokens: 4000, temperature: 0.3, route: "analyze" });
  return { analysis };
});
