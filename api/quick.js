import { callAI, checkAndCountUsage, handler, httpError } from "./_lib/ai.js";
import { quickPrompt } from "./_lib/quickPrompt.js";
// POST { form, acc, imageCount } -> { threadTitle, blocks } (raw blocks; the browser maps image refs)
export default handler(async body => {
  if (!body?.form?.name?.trim() || !body?.form?.desc?.trim()) throw httpError(400, "Service name and description are required");
  await checkAndCountUsage("quick");
  const { system, user } = quickPrompt(body);
  const out = await callAI({ system, user, maxTokens: 6000, temperature: 0.8, route: "quick" });
  if (!Array.isArray(out.blocks)) throw httpError(502, "The AI answer had no sections. Try again");
  return { threadTitle: out.threadTitle || "", blocks: out.blocks };
});
