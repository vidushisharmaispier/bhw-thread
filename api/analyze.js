import { callAI, checkAndCountUsage, handler, httpError } from "./_lib/ai.js";
import { ANALYSIS_SYSTEM, analysisUser } from "./_lib/prompts.js";

// POST { url, title, text, html, metrics } -> { analysis }
export default handler(async body => {
  if (!body.text && !body.html) throw httpError(400, "No thread content to analyze");
  await checkAndCountUsage("analyze");
  const analysis = await callAI({ system: ANALYSIS_SYSTEM, user: analysisUser(body), maxTokens: 4000, temperature: 0.3, route: "analyze" });
  return { analysis };
});
