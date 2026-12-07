// Full "competitor → original thread + graphics" pipeline (runs in the browser, AI calls go through /api)
import { normalizeBlock, createBlockData, uid } from "./core.js";
import { renderGraphic, defaultSpec, GRAPHIC_KINDS } from "./graphics.js";
import { apiGenerate } from "./api.js";
import { dbReady, storageReady, dbUploadImage, dbInsertImage } from "./supabase.js";
import { blockPlainText, copyOverlaps } from "./research.js";
import { DESIGNS, applyDesign } from "./designs.js";

const slug = s => String(s || "account").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "account";

// Draw a graphic and give it a permanent link (Supabase Storage) when image storage is set up; log it in the database
export async function makeGraphic(spec, acc, variant = 0, opts = {}) {
  const dataUrl = await renderGraphic(spec, acc, variant, opts);
  if (!storageReady) return { localData: dataUrl, url: "" };
  try {
    const url = await dbUploadImage(dataUrl, `${slug(acc.name)}/graphics`);
    if (dbReady) dbInsertImage({ account_slot: acc.slot, kind: spec.kind, instructions: spec.instructions || "", spec, url }).catch(() => {});
    return { localData: "", url };
  } catch (e) {
    console.warn("Graphic upload failed, keeping it in the browser:", e.message);
    return { localData: dataUrl, url: "" };
  }
}

export function graphicBlock(kind, spec, img, variant, style, look) {
  return normalizeBlock({ ...createBlockData("image"), ...img, width: "full", align: "CENTER", frame: false, caption: "", gen: { kind, spec, variant, style, ...(look ? { look } : {}) } });
}

// Clean up the AI's section list so it always fits the editor
function sanitizeBlocks(raw) {
  return (raw || []).map(r => {
    if (!r || !r.type) return null;
    const b = { ...r }; delete b.id;
    if (b.type === "divider") b.style = "";
    if (b.type === "cta") b.style = "";
    if (b.type === "heading") { b.gradient = null; if (b.size) b.size = String(b.size); }
    if (b.type === "pricing") b.tiers = (b.tiers || []).map(t => ({ ...t, details: Array.isArray(t.details) ? t.details.join(", ") : t.details }));
    if (b.type === "comparison" && Array.isArray(b.rows)) b.rows = b.rows.map(row => (row || []).map(String));
    return b;
  }).filter(Boolean);
}

export async function generateThread({ acc, services, competitors, instructions, style, graphicKinds, graphicStyle, samples = [], variant = 0, design = "poster", onStep = () => {} }) {
  const look = DESIGNS[design]?.visual?.look || "brand";
  const gStyle = graphicStyle || acc.style?.graphics || "poster";
  // proof poster only makes sense with your own sample screenshots
  graphicKinds = graphicKinds.filter(k => k !== "proof" || samples.length);
  onStep("Writing your thread with AI…");
  const analyses = competitors.map(c => c.analysis).filter(Boolean);
  const out = await apiGenerate({
    account: { name: acc.name, contact: acc.contact, website: acc.website, notes: acc.notes, theme: acc.theme },
    services: services.map(({ id, ...s }) => s),
    analyses, instructions, style, variant, graphicStyle: gStyle,
    graphicKinds, hasSamples: samples.length > 0, design
  });

  const wanted = new Set(graphicKinds);
  const specs = {};
  (out.graphics || []).forEach(g => { if (g && GRAPHIC_KINDS[g.kind] && !specs[g.kind]) specs[g.kind] = { ...g }; });

  const blocks = [];
  const placed = new Set();
  for (const raw of sanitizeBlocks(out.blocks)) {
    if (raw.type === "image" && raw.graphic) {
      const kind = raw.graphic;
      if (!GRAPHIC_KINDS[kind] || !wanted.has(kind) || placed.has(kind)) continue;
      blocks.push({ __graphic: kind });
      placed.add(kind);
      continue;
    }
    if (raw.type === "image" || raw.type === "gallery") continue; // no competitor/external images
    const b = normalizeBlock(applyDesign([raw], design)[0]);
    if (b) blocks.push(b);
  }
  // graphics you asked for that the AI didn't place go next to the section they illustrate
  const firstIdx = pred => blocks.findIndex(pred);
  const lastIdx = pred => { let r = -1; blocks.forEach((b, i) => { if (pred(b)) r = i; }); return r; };
  const ANCHOR = {
    banner:   () => { const h = firstIdx(b => b.type === "heading"); return h >= 0 ? h + 1 : 0; },
    services: () => { const p = firstIdx(b => b.type === "paragraph" || b.type === "highlight"); return p >= 0 ? p + 1 : (firstIdx(b => b.type === "service") >= 0 ? firstIdx(b => b.type === "service") : null); },
    features: () => { const f = firstIdx(b => b.type === "features"); return f >= 0 ? f : null; },
    packages: () => { const p = firstIdx(b => b.type === "pricing"); return p >= 0 ? p : null; },
    process:  () => { const q = firstIdx(b => b.type === "faq"); return q >= 0 ? q : null; },
    proof:    () => { const q = firstIdx(b => b.type === "faq"); return q >= 0 ? q : null; },
    faq:      () => { const q = firstIdx(b => b.type === "faq"); return q >= 0 ? q : null; },
    cta:      () => { const c = lastIdx(b => b.type === "cta"); return c >= 0 ? c : blocks.length; }
  };
  for (const kind of Object.keys(GRAPHIC_KINDS)) {
    if (!wanted.has(kind) || placed.has(kind)) continue;
    let at = ANCHOR[kind]();
    if (at === null || at === undefined) { const c = lastIdx(b => b.type === "cta"); at = c >= 0 ? c : blocks.length; }
    // keep graphics apart: if the neighbour is already a graphic, move after it
    while (blocks[at - 1]?.__graphic && at < blocks.length && kind !== "cta") at++;
    blocks.splice(at, 0, { __graphic: kind });
    placed.add(kind);
  }

  // draw graphics
  const kinds = blocks.filter(b => b.__graphic).map(b => b.__graphic);
  let n = 0;
  for (let i = 0; i < blocks.length; i++) {
    const kind = blocks[i].__graphic;
    if (!kind) continue;
    n++;
    onStep(`Designing graphic ${n} of ${kinds.length}: ${GRAPHIC_KINDS[kind].label}…`);
    const spec = specs[kind] || defaultSpec(kind, acc, services);
    spec.kind = kind;
    const v = variant + i;
    if (kind === "proof") spec.samples = samples;
    const img = await makeGraphic(spec, acc, v, { style: gStyle, samples, look });
    if (kind === "proof") delete spec.samples; // screenshots aren't stored inside the section
    blocks[i] = graphicBlock(kind, spec, img, v, gStyle, look);
  }

  onStep("Checking the text is original…");
  const genText = blocks.map(blockPlainText).join(" ") + " " + (out.threadTitle || "");
  const sources = competitors.map(c => [c.raw_content?.text, c.raw_content?.html, c.title].filter(Boolean).join(" "));
  const overlaps = sources.length ? copyOverlaps(genText, sources) : [];

  return { threadTitle: out.threadTitle, blocks: blocks.map(b => ({ ...b, id: b.id || uid() })), notes: out.notes, overlaps, design };
}
