import { AI_SCHEMA } from "../../src/lib/core.js";
// Prompt for the "quick generate from a form" modal (editor). Same rules as before, now run on the server.
export function quickPrompt({ form = {}, acc = {}, imageCount = 0 }) {
  const images = Array.from({ length: Math.max(0, Math.min(20, imageCount | 0)) });
  const system = `You write high-converting but honest BlackHatWorld Marketplace sales threads. Output ONLY a JSON object: {"threadTitle": string, "blocks": [ ... ]}.
${AI_SCHEMA}
Rules:
- Use ONLY the facts given. Never invent statistics, results, reviews, testimonials, guarantees, refund terms, delivery times or client names that are not in the input.
- Keep prices, package names and contact details exactly as given.
- Natural, confident English, no hype words like "revolutionary". Short scannable sections.
- 9 to 16 blocks. Start with a heading; end with a cta. Use dividers between major sections.
- ${images.length ? `There are ${images.length} images available: ${images.map((_, i) => "IMG" + (i + 1)).join(", ")}. IMG1 is the banner. Use every image exactly once via "ref".` : "There are no images; do not add image or gallery blocks."}
- threadTitle: max 140 characters, keyword-rich like real BHW marketplace titles.`;
  const user = JSON.stringify({
    account: { name: acc.name, tone_notes: acc.notes || "", default_contact: acc.contact || "", website: acc.website || "" },
    service_name: form.name, description: form.desc, features_and_benefits: form.features, pricing_and_packages: form.pricing,
    target_audience: form.audience, website: form.website, contact: form.contact, additional_instructions: form.extra,
    preferred_thread_title: form.title || undefined
  }, null, 1);
  return { system, user };
}
