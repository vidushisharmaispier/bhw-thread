import { callAI, checkAndCountUsage, handler, httpError } from "./_lib/ai.js";
import { regenerateSystem, regenerateUser } from "./_lib/prompts.js";

// POST { account, services, target: "title"|"block", block?, threadTitle?, outline?, instructions? }
export default handler(async body => {
  if (!body.account?.name) throw httpError(400, "Choose an account first");
  await checkAndCountUsage("regenerate");
  const out = await callAI({ system: regenerateSystem(), user: regenerateUser(body), maxTokens: 3000, temperature: 0.95, route: "regenerate" });
  if (body.target === "title") { if (!out.threadTitle) throw httpError(502, "No title returned"); return { threadTitle: String(out.threadTitle).slice(0, 150) }; }
  if (!out.block || typeof out.block !== "object") throw httpError(502, "No section returned");
  return { block: out.block };
});
