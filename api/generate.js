import { callAI, checkAndCountUsage, handler, httpError } from "./_lib/ai.js";
import { generationSystem, generationUser } from "./_lib/prompts.js";

// POST { account, services, analyses, instructions, style, variant } -> { threadTitle, blocks, graphics, notes }
export default handler(async body => {
  if (!body.account?.name) throw httpError(400, "Choose an account first");
  if (!Array.isArray(body.services) || !body.services.length) throw httpError(400, "This account has no services selected");
  await checkAndCountUsage("generate");
  const out = await callAI({ system: generationSystem(), user: generationUser(body), maxTokens: 10000, temperature: 0.85, route: "generate" });
  if (!Array.isArray(out.blocks) || !out.blocks.length) throw httpError(502, "The AI answer had no sections. Try again");
  return { threadTitle: String(out.threadTitle || "").slice(0, 150), blocks: out.blocks, graphics: Array.isArray(out.graphics) ? out.graphics : [], notes: out.notes || "", _meta: out._meta || null }; // _meta = timing/tokens for diagnostics (ignored by the UI)
});
