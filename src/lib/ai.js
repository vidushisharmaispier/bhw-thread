import { AI_SCHEMA, normalizeBlock, stylePreset } from "./core.js";

export async function apiGenerate(form, acc, images, { provider, key, model }) {
  key = (key || "").trim();
  model = (model || "").trim() || (provider === "openai" ? "gpt-4o-mini" : "gemini-2.5-flash");
  if (!key) throw new Error("Enter your API key (or switch Engine to the built-in generator)");
  const sys = `You write high-converting but honest BlackHatWorld Marketplace sales threads. Output ONLY a JSON object: {"threadTitle": string, "blocks": [ ... ]}.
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
  let text;
  if (provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, temperature: 0.8, response_format: { type: "json_object" }, messages: [{ role: "system", content: sys }, { role: "user", content: user }] })
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error?.message || `OpenAI error ${res.status}`);
    text = j.choices?.[0]?.message?.content;
  } else {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: sys + "\n\nINPUT:\n" + user }] }], generationConfig: { temperature: 0.8, responseMimeType: "application/json" } })
    });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error?.message || `Gemini error ${res.status}`);
    text = j.candidates?.[0]?.content?.parts?.map(p => p.text).join("") || "";
  }
  if (!text) throw new Error("The AI returned an empty answer");
  const s = text.indexOf("{"), e = text.lastIndexOf("}");
  const data = JSON.parse(text.slice(s, e + 1));
  const refImg = ref => { const n = parseInt(String(ref || "").replace(/\D/g, ""), 10); return images[n - 1] || null; };
  const blocks = (data.blocks || []).map(raw => {
    if (!raw || !raw.type) return null;
    const r = { ...raw }; delete r.id;
    if (r.type === "image") { const im = refImg(r.ref); if (!im) return null; Object.assign(r, { ...im, caption: r.caption || "" }); delete r.ref; }
    if (r.type === "gallery") { r.items = (r.items || []).map(it => { const im = refImg(it.ref); return im ? { ...im, caption: it.caption || "" } : null; }).filter(Boolean); if (!r.items.length) return null; }
    if (r.type === "pricing") r.tiers = (r.tiers || []).map(t => ({ ...t, details: Array.isArray(t.details) ? t.details.join(", ") : t.details }));
    if (r.type === "comparison" && Array.isArray(r.rows)) r.rows = r.rows.map(row => (row || []).map(String));
    if (r.type === "divider") r.style = "";
    if (r.type === "cta") { r.style = ""; if (!r.url) { const tg = (form.contact || acc.contact || "").match(/@[\w\d_]{3,}/); r.url = form.website || acc.website || (tg ? tg[0] : ""); } }
    if (r.type === "heading") r.gradient = null;
    return normalizeBlock(r);
  }).filter(Boolean);
  if (!blocks.length) throw new Error("The AI answer had no usable sections");
  return { threadTitle: String(data.threadTitle || form.title || form.name).slice(0, 150), blocks, stylePatch: stylePreset(form.style) };
}
