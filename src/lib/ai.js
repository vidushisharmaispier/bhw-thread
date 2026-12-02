import { normalizeBlock, stylePreset } from "./core.js";
import { apiQuick } from "./api.js";

// Quick "form" generator: the AI runs on our server (/api/quick) with the server's provider key.
// No AI key is ever entered, stored or sent from the browser.
export async function apiGenerate(form, acc, images) {
  const data = await apiQuick({
    form: { name: form.name, title: form.title, desc: form.desc, features: form.features, pricing: form.pricing, audience: form.audience, website: form.website, contact: form.contact, extra: form.extra },
    acc: { name: acc.name, notes: acc.notes || "", contact: acc.contact || "", website: acc.website || "" },
    imageCount: images.length
  });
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
