// Pure logic shared by the React app: data model, BBCode compiler + renderer, analysis, generator

export const PRESET_THEMES = [
  { name: "Gold", primary: "#E5A00D", secondary: "#38BDF8", accent: "#10B981" },
  { name: "Telegram Blue", primary: "#2AABEE", secondary: "#818CF8", accent: "#10B981" },
  { name: "Cyber Neon", primary: "#06B6D4", secondary: "#EC4899", accent: "#FACC15" },
  { name: "Emerald", primary: "#10B981", secondary: "#F59E0B", accent: "#34D399" },
  { name: "Royal Violet", primary: "#A855F7", secondary: "#F43F5E", accent: "#F59E0B" },
  { name: "Crimson", primary: "#EF4444", secondary: "#F97316", accent: "#FACC15" },
  { name: "Luxury", primary: "#D4AF37", secondary: "#CBD5E1", accent: "#10B981" }
];

export const XF_FONTS = ["Arial", "Book Antiqua", "Courier New", "Georgia", "Tahoma", "Times New Roman", "Trebuchet MS", "Verdana"];

export const DIVIDER_STYLES = { solid: "Solid line", prism: "Prism ░▒▓", diamond: "Diamond ◆", sparkle: "Sparkle ⋆☆⋆", bar: "Bar ▬", dots: "Dots • • •", wave: "Wave ～" };

export const CTA_STYLES = { block: "Block ▛ ━━➤ ▜", bracket: "Bracket 【 】", arrow: "Arrow ➜", pill: "Pill ( )", table: "Boxed button" };

export const BLOCK_DEFS = [
  { type: "heading",    icon: "H",   label: "Heading" },
  { type: "paragraph",  icon: "¶",   label: "Text" },
  { type: "image",      icon: "🖼",  label: "Image" },
  { type: "gallery",    icon: "▦",   label: "Gallery" },
  { type: "pricing",    icon: "$",   label: "Pricing Table" },
  { type: "comparison", icon: "⇄",   label: "Comparison" },
  { type: "features",   icon: "✦",   label: "Feature Box" },
  { type: "service",    icon: "◈",   label: "Service Section" },
  { type: "highlight",  icon: "!",   label: "Highlight Box" },
  { type: "cta",        icon: "➤",   label: "Button / CTA" },
  { type: "divider",    icon: "━",   label: "Divider" },
  { type: "spacer",     icon: "↕",   label: "Spacing" },
  { type: "spoiler",    icon: "▸",   label: "Spoiler" },
  { type: "quote",      icon: "❝",   label: "Quote" },
  { type: "faq",        icon: "?",   label: "FAQ" },
  { type: "custom",     icon: "</>", label: "Custom BBCode" }
];

export const BLOCK_LABEL = Object.fromEntries(BLOCK_DEFS.map(d => [d.type, d.label]));
BLOCK_LABEL.table = "Comparison";

export function uid(p = "b") { return p + "_" + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3); }

export function clone(o) { return JSON.parse(JSON.stringify(o)); }

export function escapeHtml(str) { return String(str ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

export function defaultStyle() {
  return { headingFont: "Georgia", bodyFont: "Verdana", bodySize: "4", divider: "prism", cta: "block", gradient: true, pricingLayout: "columns", featuresLayout: "grid", graphics: "poster" };
}

export function defaultAccount(idx, name, theme) {
  return {
    id: `acc_${idx}`, slot: idx, name,
    rank: "Jr. VIP", userTitle: "", logo: "",
    contact: "", website: "", notes: "",
    theme: { ...theme },
    style: defaultStyle(),
    prevUrls: "", prevBBCode: "", prevImages: [],
    threadTitle: "",
    blocks: [],
    manualBBCode: null,
    saved: [],
    lastForm: null,
    services: []
  };
}

export function createBlockData(type, overrides = {}) {
  const base = { id: uid(), type };
  switch (type) {
    case "heading":
      // gradientColors: your own gradient (start, middle, end); empty = the account's colours
      return { ...base, kicker: "SECTION", title: "Your Headline Here", subtitle: "", font: "", size: "7", align: "CENTER", gradient: null, color: "primary", gradientColors: [], symbolColor: "", bold: true, italic: false, underline: false, upper: false, ...overrides };
    case "paragraph":
      return { ...base, text: "Write your paragraph copy here. You can use [B]bold[/B], [I]italic[/I] and [URL='https://example.com']links[/URL].", font: "", size: "", align: "LEFT", bold: false, italic: false, color: "", ...overrides };
    case "image":
      return { ...base, localData: "", url: "", attachId: "", useAttach: false, width: "100%", align: "CENTER", caption: "", frame: false, link: "", ...overrides };
    case "gallery":
      return { ...base, title: "Screenshots", layout: "2col", thumbWidth: 280, items: [], ...overrides };
    case "comparison":
      return { ...base, title: "Comparison", headers: ["Feature", "Us", "Others"], rows: [["Feature one", "✔", "✘"], ["Feature two", "✔", "✘"]], highlightCol: 1, ...overrides };
    case "pricing":
      return {
        ...base, title: "Packages & Pricing", layout: "", note: "",
        tiers: [
          { name: "Starter", price: "$49", details: "Key deliverable details", ctaText: "Order Starter", ctaUrl: "", featured: false },
          { name: "Pro", price: "$99", details: "Expanded deliverable details", ctaText: "Order Pro", ctaUrl: "", featured: true }
        ],
        ...overrides
      };
    case "features":
      return { ...base, title: "Key Features", layout: "", items: ["Feature one", "Feature two", "Feature three", "Feature four"], ...overrides };
    case "service":
      return { ...base, icon: "◈", title: "Service Name", price: "", description: "Describe this service in one or two sentences.", bullets: ["What's included", "Another deliverable"], image: { localData: "", url: "", attachId: "", useAttach: false }, layout: "card", ...overrides };
    case "highlight":
      return { ...base, tone: "brand", title: "Important", text: "Use this box to call out guarantees, turnaround times or special offers.", variant: "box", ...overrides };
    case "divider":
      return { ...base, style: "", ...overrides };
    case "cta":
      return { ...base, label: "ORDER NOW", url: "", style: "", subtext: "Reach out via BHW PM or Telegram", ...overrides };
    case "spoiler":
      // items: images shown inside the spoiler (like a gallery); imagePos: above or below the text
      // align: where the spoiler button sits; textAlign: the text inside ("" = same as the button)
      return { ...base, title: "Click to open details", content: "Put FAQ answers, policies, or extra details here.", items: [], imagePos: "below", imageUrl: "", align: "LEFT", textAlign: "", ...overrides };
    case "quote":
      return { ...base, text: "Highlight a key message or summary inside a native BHW quote box.", author: "", align: "CENTER", ...overrides };
    case "spacer":
      return { ...base, lines: 2, ...overrides };
    case "faq":
      return { ...base, title: "Frequently Asked Questions", layout: "spoilers", align: "LEFT", textAlign: "", items: [{ q: "How do I order?", a: "Send us a message with the package you want." }], ...overrides };
    case "custom":
      return { ...base, name: "Custom section", bbcode: "[CENTER][B]Your custom BBCode[/B][/CENTER]", ...overrides };
    default:
      return base;
  }
}

export function normalizeBlock(raw) {
  if (!raw || typeof raw !== "object") return null;
  let type = raw.type === "table" ? "comparison" : raw.type;
  if (!BLOCK_LABEL[type]) return null;
  const b = createBlockData(type);
  const merged = { ...b, ...raw, type, id: raw.id || b.id };
  delete merged.open;
  if (type === "gallery") merged.items = Array.isArray(merged.items) ? merged.items.map(it => ({ localData: "", url: "", attachId: "", useAttach: false, caption: "", ...it })) : [];
  if (type === "heading") {
    merged.bold = merged.bold !== false; // older headings were always bold
    merged.italic = !!merged.italic; merged.underline = !!merged.underline; merged.upper = !!merged.upper;
  }
  if (type === "heading") merged.gradientColors = (Array.isArray(merged.gradientColors) ? merged.gradientColors : []).filter(c => ["primary", "secondary", "accent"].includes(c) || isHex(c)).slice(0, 3);
  if (type === "spoiler") {
    merged.items = Array.isArray(merged.items) ? merged.items.map(it => ({ localData: "", url: "", attachId: "", useAttach: false, caption: "", ...it })) : [];
    if (String(merged.imageUrl || "").trim()) { merged.items.push({ localData: "", url: merged.imageUrl.trim(), attachId: "", useAttach: false, caption: "" }); merged.imageUrl = ""; } // older single "Image URL inside"
    if (merged.imagePos !== "above") merged.imagePos = "below";
  }
  if (type === "spoiler" || type === "faq") {
    if (!["LEFT", "CENTER", "RIGHT"].includes(merged.align)) merged.align = "LEFT";
    if (!["", "LEFT", "CENTER", "RIGHT"].includes(merged.textAlign)) merged.textAlign = "";
  }
  if (type === "pricing") merged.tiers = Array.isArray(merged.tiers) ? merged.tiers.map(t => ({ name: "", price: "", details: "", ctaText: "", ctaUrl: "", featured: false, ...t })) : [];
  if (type === "faq") merged.items = Array.isArray(merged.items) ? merged.items.map(it => ({ q: String(it?.q ?? ""), a: String(it?.a ?? "") })) : [];
  if (type === "image" && merged.gen && typeof merged.gen !== "object") delete merged.gen;
  if (type === "features") merged.items = Array.isArray(merged.items) ? merged.items.map(String) : [];
  if (type === "service") { merged.bullets = Array.isArray(merged.bullets) ? merged.bullets.map(String) : []; merged.image = { localData: "", url: "", attachId: "", useAttach: false, ...(merged.image || {}) }; }
  if (type === "comparison") {
    merged.headers = Array.isArray(merged.headers) && merged.headers.length ? merged.headers.map(String) : ["Column 1", "Column 2"];
    merged.rows = Array.isArray(merged.rows) ? merged.rows.map(r => merged.headers.map((_, i) => String((r || [])[i] ?? ""))) : [];
  }
  return merged;
}

export function normalizeAccount(a, idx) {
  const d = defaultAccount(idx, a?.name || `BHW Account ${idx}`, PRESET_THEMES[(idx - 1) % PRESET_THEMES.length]);
  const acc = { ...d, ...(a || {}) };
  acc.id = `acc_${idx}`; acc.slot = idx;
  acc.theme = { ...d.theme, ...(a?.theme || {}) };
  acc.style = { ...defaultStyle(), ...(a?.style || {}) };
  acc.blocks = (Array.isArray(acc.blocks) ? acc.blocks : []).map(normalizeBlock).filter(Boolean);
  acc.services = (Array.isArray(acc.services) ? acc.services : []).map(normalizeService);
  acc.mascots = Array.isArray(acc.mascots) ? acc.mascots.filter(x => typeof x === "string" && x).slice(0, 6) : [];
  acc.saved = (Array.isArray(acc.saved) ? acc.saved : []).map(s => ({ ...s, blocks: (s.blocks || []).map(normalizeBlock).filter(Boolean) }));
  acc.prevImages = Array.isArray(acc.prevImages) ? acc.prevImages : [];
  if (acc.manualBBCode === undefined) acc.manualBBCode = null;
  return acc;
}

export function freshState() {
  return {
    version: 2,
    activeAccountId: "acc_1",
    previewTheme: "dark",
    sheetUrl: "",
    ai: { provider: "local" },
    supabase: { url: "", key: "", bucket: "bhw-images", autoUpload: true },
    library: [],
    removedAccounts: [],
    accounts: [1, 2, 3, 4].map(i => normalizeAccount(null, i))
  };
}

export function normalizeLibEntry(e) {
  return {
    id: e.id || uid("t"), accountSlot: Number(e.accountSlot) || 1, accountName: e.accountName || "",
    title: e.title || "Untitled", isTemplate: !!e.isTemplate,
    blocks: (e.blocks || []).map(normalizeBlock).filter(Boolean),
    threadTitle: e.threadTitle || "", bbcode: e.bbcode || "",
    createdAt: e.createdAt || new Date().toISOString(), updatedAt: e.updatedAt || new Date().toISOString(),
    status: e.status === "generated" ? "generated" : "draft",
    synced: !!e.synced
  };
}

// Accounts are kept by slot number (1, 2, 3 …). Slots 1–4 are your original accounts and always exist
// unless you removed them; accounts you add get the next free slot. A removed slot is never reused,
// so saved threads that point at it never move to another account.
export function normalizeAccounts(list, removed = []) {
  const gone = new Set(removed.map(Number));
  const bySlot = new Map();
  (Array.isArray(list) ? list : []).forEach((a, i) => {
    if (!a) return;
    const slot = Number(a.slot) || i + 1;
    if (slot < 1 || gone.has(slot) || bySlot.has(slot)) return;
    bySlot.set(slot, normalizeAccount(a, slot));
  });
  [1, 2, 3, 4].forEach(slot => { if (!bySlot.has(slot) && !gone.has(slot)) bySlot.set(slot, normalizeAccount(null, slot)); });
  const out = [...bySlot.values()].sort((a, b) => a.slot - b.slot);
  return out.length ? out : [normalizeAccount(null, 1)];
}

export function nextAccountSlot(accounts = [], removed = [], library = []) {
  return Math.max(4, ...accounts.map(a => Number(a.slot) || 0), ...removed.map(Number), ...library.map(e => Number(e.accountSlot) || 0)) + 1;
}

export function normalizeState(s) {
  const st = { ...freshState(), ...(s || {}) };
  st.removedAccounts = (Array.isArray(s?.removedAccounts) ? s.removedAccounts : []).map(Number).filter(n => n > 0);
  st.accounts = normalizeAccounts(s?.accounts, st.removedAccounts);
  if (!st.accounts.some(a => a.id === st.activeAccountId)) st.activeAccountId = st.accounts[0]?.id || "acc_1";
  // AI keys never live in the browser: drop any key saved by older versions
  st.ai = { provider: s?.ai?.provider === "server" ? "server" : "local" };
  st.supabase = { url: "", key: "", bucket: "bhw-images", autoUpload: true, ...(s?.supabase || {}) };
  st.library = (Array.isArray(s?.library) ? s.library : []).map(normalizeLibEntry);
  st.competitors = Array.isArray(s?.competitors) ? s.competitors : [];
  // older per-account "saved" lists move into the shared library
  st.accounts.forEach(a => {
    (a.saved || []).forEach(sv => st.library.push(normalizeLibEntry({ ...sv, accountSlot: a.slot, accountName: a.name, title: sv.name || sv.title })));
    a.saved = [];
  });
  return st;
}

export function migrateV1(v1) {
  const st = freshState();
  if (!v1 || !Array.isArray(v1.accounts)) return st;
  st.accounts = [1, 2, 3, 4].map(i => {
    const old = v1.accounts[i - 1];
    if (!old) return normalizeAccount(null, i);
    return normalizeAccount({
      name: old.name, rank: old.rank, logo: old.logo || "",
      theme: old.theme, prevUrls: old.prevUrls || "", prevImages: old.prevImages || [],
      blocks: old.blocks || []
    }, i);
  });
  if (v1.activeAccountId) st.activeAccountId = v1.activeAccountId;
  return st;
}

export function readAndCompressImage(file, maxDim = 1400, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        if (file.type === "image/gif") return resolve(reader.result); // keep animation
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const r = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * r); height = Math.round(height * r);
        }
        const c = document.createElement("canvas");
        c.width = width; c.height = height;
        c.getContext("2d").drawImage(img, 0, 0, width, height);
        let out = c.toDataURL("image/webp", quality);
        if (!out.startsWith("data:image/webp")) out = c.toDataURL("image/jpeg", quality);
        resolve(out);
      };
      img.onerror = () => resolve(reader.result);
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function normalizeImageUrl(u) {
  u = (u || "").trim();
  if (!u) return "";
  let m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{20,})/);
  if (m) return `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1200`;
  m = u.match(/^https?:\/\/(?:www\.)?imgur\.com\/(\w{5,8})$/);
  if (m) return `https://i.imgur.com/${m[1]}.png`;
  m = u.match(/^https?:\/\/(?:www\.)?dropbox\.com\/(.+)\?dl=0$/);
  if (m) return u.replace("?dl=0", "?raw=1");
  return u;
}

export function imgSrcFor(item) { return item?.localData || normalizeImageUrl(item?.url) || ""; }

export function imgStatus(item) {
  if (item?.useAttach && String(item.attachId || "").replace(/\D/g, "")) return "attach";
  if ((item?.url || "").trim()) return "url";
  if (item?.localData) return "local";
  return "empty";
}

export function hexToRgb(h) {
  h = (h || "#000000").replace("#", "");
  if (h.length === 3) h = h.split("").map(c => c + c).join("");
  const n = parseInt(h, 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r, g, b) { return "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase(); }

export function lerpHex(a, b, t) { const c1 = hexToRgb(a), c2 = hexToRgb(b); return rgbToHex(c1[0] + (c2[0] - c1[0]) * t, c1[1] + (c2[1] - c1[1]) * t, c1[2] + (c2[2] - c1[2]) * t); }

export function luminance(hex) { const [r, g, b] = hexToRgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }

export function isHex(v) { return /^#?[0-9a-f]{6}$/i.test((v || "").trim()) || /^#?[0-9a-f]{3}$/i.test((v || "").trim()); }

export function fixHex(v) { v = (v || "").trim(); if (!v) return ""; if (!v.startsWith("#")) v = "#" + v; if (v.length === 4) v = "#" + v.slice(1).split("").map(c => c + c).join(""); return v.toUpperCase(); }

export function uiAccentLight(hex) { let h = hex; let guard = 0; while (luminance(h) > 0.6 && guard++ < 6) h = lerpHex(h, "#000000", 0.18); return h; }

export function uiAccentFor(hex) { let h = hex; let guard = 0; while (luminance(h) < 0.42 && guard++ < 6) h = lerpHex(h, "#FFFFFF", 0.22); return h; }

// The three colours of a heading's gradient: your own if set (2 or 3), otherwise the account's
export function headingGradient(b, t) {
  const own = (b?.gradientColors || []).map(c => resolveColor(c, t)).filter(Boolean);
  if (own.length >= 3) return own.slice(0, 3);
  if (own.length === 2) return [own[0], lerpHex(own[0], own[1], 0.5), own[1]];
  return [t.primary, t.secondary, t.accent];
}

// The colours of pasted letter-by-letter gradient text: start, middle and end
export function gradientStopsFromBB(bb) {
  const hexes = [...String(bb || "").matchAll(/\[COLOR=["']?(#[0-9a-f]{3}(?:[0-9a-f]{3})?)["']?\]/gi)].map(m => fixHex(m[1]));
  if (hexes.length < 2) return [];
  return [hexes[0], hexes[Math.floor((hexes.length - 1) / 2)], hexes[hexes.length - 1]];
}

// A spoiler (or a run of spoilers) placed left / center / right. Wrapping it in [CENTER] or [RIGHT] moves
// the button; the text inside follows unless textAlign says otherwise.
export function alignSpoiler(spoilerBB, align) {
  return align && align !== "LEFT" ? `[${align}]${spoilerBB}[/${align}]` : spoilerBB;
}
export function spoilerBody(body, align, textAlign) {
  const inside = textAlign || align || "LEFT";
  const outer = align || "LEFT";
  return inside !== outer && body ? `[${inside}]${body}[/${inside}]` : body;
}

// Split text into what people see as single characters (an emoji with its markers counts as one)
export function graphemes(text) {
  const str = String(text ?? "");
  if (typeof Intl !== "undefined" && Intl.Segmenter) return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(str)].map(x => x.segment);
  return [...str];
}
// a full-colour emoji (draws in its own colours; text colour doesn't change it)
export function isColorEmoji(g) {
  return /\p{Extended_Pictographic}/u.test(g) && (/\uFE0F|\u20E3/.test(g) || /\p{Emoji_Presentation}/u.test(g));
}
// a plain symbol like ★ ✦ ➜ ♔ that takes the text colour
export function isSymbolChar(g) {
  return !isColorEmoji(g) && /[\p{So}\u2190-\u21FF\u27F0-\u27FF\u2900-\u297F\u2B00-\u2BFF]/u.test(g);
}

// Letter-by-letter gradient. Colour emoji are left alone (they keep their own colours); plain symbols use
// symbolColor when given, otherwise they're part of the gradient.
export function gradientBB(text, colors, symbolColor = "") {
  const chars = graphemes(text);
  const inGradient = ch => ch.trim() && !isColorEmoji(ch) && !(symbolColor && isSymbolChar(ch));
  const count = chars.filter(inGradient).length;
  let i = 0;
  return chars.map(ch => {
    if (!ch.trim() || isColorEmoji(ch)) return ch;
    if (symbolColor && isSymbolChar(ch)) return `[COLOR=${symbolColor}]${ch}[/COLOR]`;
    const t = count <= 1 ? 0 : i++ / (count - 1);
    const hex = t <= 0.5 ? lerpHex(colors[0], colors[1], t * 2) : lerpHex(colors[1], colors[2], (t - 0.5) * 2);
    return `[COLOR=${hex}]${ch}[/COLOR]`;
  }).join("");
}

// One colour for the text, another for plain symbols (★ ✦ ➜ …); colour emoji keep their own colours
export function solidWithSymbols(text, color, symbolColor) {
  if (!symbolColor || symbolColor === color) return `[COLOR=${color}]${text}[/COLOR]`;
  const runs = [];
  for (const ch of graphemes(text)) {
    const c = isSymbolChar(ch) ? symbolColor : color;
    if (runs.length && runs[runs.length - 1].c === c) runs[runs.length - 1].t += ch; else runs.push({ c, t: ch });
  }
  return runs.map(r => `[COLOR=${r.c}]${r.t}[/COLOR]`).join("");
}

export async function analyzeImagesForPalette(srcs) {
  const buckets = new Map();
  let analyzed = 0, blocked = 0;
  for (const src of srcs) {
    await new Promise(res => {
      const img = new Image();
      if (!src.startsWith("data:")) img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const c = document.createElement("canvas");
          c.width = 72; c.height = 72;
          const ctx = c.getContext("2d");
          ctx.drawImage(img, 0, 0, 72, 72);
          const px = ctx.getImageData(0, 0, 72, 72).data;
          for (let i = 0; i < px.length; i += 4) {
            const r = px[i], g = px[i + 1], b = px[i + 2], a = px[i + 3];
            if (a < 140) continue;
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            const sat = max === 0 ? 0 : (max - min) / max;
            if (lum < 45 || lum > 235 || sat < 0.22) continue;
            const q = v => Math.round(v / 24) * 24;
            const key = `${q(r)},${q(g)},${q(b)}`;
            const prev = buckets.get(key) || { r: q(r), g: q(g), b: q(b), score: 0 };
            prev.score += 0.6 + sat * 1.4;
            buckets.set(key, prev);
          }
          analyzed++;
        } catch { blocked++; }
        res();
      };
      img.onerror = () => { blocked++; res(); };
      img.src = src;
    });
  }
  const sorted = [...buckets.values()].sort((a, b) => b.score - a.score);
  const picked = [];
  for (const col of sorted) {
    if (!picked.some(p => Math.hypot(p.r - col.r, p.g - col.g, p.b - col.b) < 75)) picked.push(col);
    if (picked.length === 3) break;
  }
  return { colors: picked.map(c => rgbToHex(c.r, c.g, c.b)), analyzed, blocked };
}

export function analyzeBBCodeStyle(bb) {
  const res = { colors: [], headingFont: null, bodyFont: null, gradient: null, divider: null, cta: null, pricingLayout: null, featuresLayout: null, bodySize: null, notes: [] };
  if (!bb || !bb.trim()) return res;
  const colorCounts = {};
  const re = /\[COLOR=["']?(#[0-9a-f]{3,6}|rgb\([^)]+\))["']?\]([\s\S]*?)\[\/COLOR\]/gi;
  let m, singleChar = 0, totalColor = 0;
  while ((m = re.exec(bb))) {
    let hex = m[1];
    if (hex.startsWith("rgb")) { const n = hex.match(/\d+/g).map(Number); hex = rgbToHex(n[0], n[1], n[2]); }
    hex = fixHex(hex);
    totalColor++;
    if ([...m[2]].length === 1) singleChar++;
    const [r, g, b] = hexToRgb(hex);
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const sat = max === 0 ? 0 : (max - min) / max;
    const lum = luminance(hex);
    if (sat < 0.2 || lum < 0.12 || lum > 0.95) continue; // skip greys
    colorCounts[hex] = (colorCounts[hex] || 0) + Math.max(1, [...m[2]].length > 1 ? 3 : 1);
  }
  const sortedColors = Object.entries(colorCounts).sort((a, b) => b[1] - a[1]).map(e => e[0]);
  const picked = [];
  for (const hex of sortedColors) {
    const c = hexToRgb(hex);
    if (!picked.some(p => { const d = hexToRgb(p); return Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2]) < 70; })) picked.push(hex);
    if (picked.length === 3) break;
  }
  res.colors = picked;
  if (totalColor > 12 && singleChar / totalColor > 0.5) { res.gradient = true; res.notes.push("letter-by-letter gradient headings"); }
  else if (totalColor > 0) res.gradient = false;

  // fonts — large sizes = heading font
  const fontRe = /\[FONT=["']?([^\]"']+)["']?\]([\s\S]{0,400}?)\[\/FONT\]/gi;
  const fh = {}, fb = {};
  while ((m = fontRe.exec(bb))) {
    const f = m[1].trim();
    const known = XF_FONTS.find(x => x.toLowerCase() === f.toLowerCase()) || f;
    const big = /\[SIZE=["']?[5-7]/i.test(m[2]);
    (big ? fh : fb)[known] = ((big ? fh : fb)[known] || 0) + 1;
  }
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  res.headingFont = top(fh); res.bodyFont = top(fb);
  if (res.headingFont) res.notes.push(`heading font ${res.headingFont}`);
  if (res.bodyFont) res.notes.push(`body font ${res.bodyFont}`);
  const sizes = {};
  (bb.match(/\[SIZE=["']?([1-7])/gi) || []).forEach(s => { const n = s.replace(/\D/g, ""); sizes[n] = (sizes[n] || 0) + 1; });
  if (sizes["3"] || sizes["4"] || sizes["5"]) res.bodySize = ["3", "4", "5"].sort((a, b) => (sizes[b] || 0) - (sizes[a] || 0))[0];

  if (/░▒▓/.test(bb)) res.divider = "prism";
  else if (/◆/.test(bb) && /━/.test(bb)) res.divider = "diamond";
  else if (/[⋆☆]/.test(bb)) res.divider = "sparkle";
  else if (/▬{4,}/.test(bb)) res.divider = "bar";
  else if (/[～〜~]{6,}/.test(bb)) res.divider = "wave";
  else if (/(•\s*){5,}/.test(bb)) res.divider = "dots";
  else if (/━{6,}|─{6,}|_{10,}|={10,}/.test(bb)) res.divider = "solid";
  if (res.divider) res.notes.push(`${res.divider} dividers`);

  if (/【/.test(bb)) res.cta = "bracket";
  else if (/➜|➔|→/.test(bb) && /\[URL/i.test(bb)) res.cta = "arrow";
  else if (/▛|▜/.test(bb)) res.cta = "block";
  if (res.cta) res.notes.push(`${res.cta} buttons`);

  const tables = (bb.match(/\[TABLE/gi) || []).length;
  if (tables) {
    const firstTable = bb.slice(bb.search(/\[TABLE/i));
    const firstRow = (firstTable.match(/\[TR\]([\s\S]*?)\[\/TR\]/i) || [])[1] || "";
    const cells = (firstRow.match(/\[T[HD]/gi) || []).length;
    res.pricingLayout = cells >= 3 ? "columns" : "stacked";
    res.notes.push(`${tables} table(s)`);
  }
  if (/\[LIST=1\]|\b0[1-9]\b/.test(bb)) res.featuresLayout = "numbered";
  else if (/✔|✓|☑/.test(bb)) res.featuresLayout = "spec";
  return res;
}

export const MUTED = "#94A3B8";

export const TONES = {
  brand:   { label: "Brand",   icon: "★" },
  info:    { label: "Info",    icon: "ℹ", color: "#38BDF8" },
  success: { label: "Success", icon: "✔", color: "#10B981" },
  warning: { label: "Warning", icon: "⚠", color: "#F59E0B" },
  danger:  { label: "Alert",   icon: "⛔", color: "#EF4444" }
};

export function resolveColor(val, t) {
  if (!val) return "";
  if (val === "primary" || val === "secondary" || val === "accent") return t[val];
  return isHex(val) ? fixHex(val) : "";
}

export function contactUrl(u) {
  u = (u || "").trim();
  if (!u) return "";
  if (/^@[\w\d_]{3,}$/.test(u)) return "https://t.me/" + u.slice(1);
  if (/^t\.me\//i.test(u)) return "https://" + u;
  if (/^www\./i.test(u)) return "https://" + u;
  if (/^[\w-]+\.[a-z]{2,}(\/\S*)?$/i.test(u)) return "https://" + u;
  return u;
}

export function bbAttr(s) { return String(s || "").replace(/"/g, "'").replace(/[\[\]]/g, ""); }

export function widthPx(w) {
  // returns px number or null (= full width)
  if (w === undefined || w === null || w === "" || w === "full" || w === "100%") return null;
  const s = String(w).trim();
  if (/^\d+(\.\d+)?%$/.test(s)) return Math.max(40, Math.round(parseFloat(s) / 100 * 860));
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function detailLines(details) {
  const d = String(details || "").trim();
  if (!d) return [];
  if (d.includes("\n")) return d.split("\n").map(s => s.trim()).filter(Boolean);
  const parts = d.split(/\s*[,;]\s*/).filter(Boolean);
  return parts.length >= 2 ? parts : [d];
}

export function splitTitleDetail(s) {
  const m = String(s).match(/^\s*([^:–—]{2,48}?)\s*(?::|\s[–—-]\s)\s*(.+)$/);
  return m ? { title: m[1].trim(), detail: m[2].trim() } : null;
}

export function imageTag(item, width, ctx, idxLabel) {
  const st = imgStatus(item);
  if (st === "attach") {
    const id = String(item.attachId).replace(/\D/g, "");
    return `[ATTACH type="full"${width ? ` width="${width}px"` : ""}]${id}[/ATTACH]`;
  }
  const wAttr = width ? ` width="${width}px"` : "";
  if (st === "url") return `[IMG${wAttr}]${normalizeImageUrl(item.url)}[/IMG]`;
  if (st === "local") {
    if (ctx.preview) return `[IMG${wAttr}]${item.localData}[/IMG]`;
    ctx.localImages = (ctx.localImages || 0) + 1;
    return `[IMG${wAttr}]https://REPLACE-WITH-HOSTED-URL/image-${ctx.localImages}.png[/IMG]`;
  }
  return ctx.preview ? `[ICODE]🖼 ${idxLabel || "Image"}: upload a file or paste a URL[/ICODE]` : "";
}

export function compileBlock(b, ctx) {
  const t = ctx.t, s = ctx.s;
  const hf = b.font || s.headingFont || "Georgia";
  const bf = s.bodyFont || "Verdana";
  switch (b.type) {
    case "heading": {
      const grad = b.gradient === null || b.gradient === undefined ? !!s.gradient : !!b.gradient;
      const col = resolveColor(b.color, t) || t.primary;
      const lines = [];
      if (b.kicker?.trim()) lines.push(`[FONT=Courier New][SIZE=2][COLOR=${MUTED}]✦  ${b.kicker.trim().toUpperCase()}  ✦[/COLOR][/SIZE][/FONT]`);
      if (b.title?.trim()) {
        const sym = resolveColor(b.symbolColor, t);
        const text = b.upper ? b.title.trim().toUpperCase() : b.title.trim();
        let main = grad ? gradientBB(text, headingGradient(b, t), sym) : solidWithSymbols(text, col, sym);
        if (b.underline) main = `[U]${main}[/U]`;
        if (b.italic) main = `[I]${main}[/I]`;
        if (b.bold !== false) main = `[B]${main}[/B]`;
        lines.push(`[FONT=${hf}][SIZE=${b.size || "7"}]${main}[/SIZE][/FONT]`);
      }
      if (b.subtitle?.trim()) lines.push(`[FONT=${hf}][SIZE=4][I][COLOR=${t.secondary}]${b.subtitle.trim()}[/COLOR][/I][/SIZE][/FONT]`);
      if (!lines.length) return ctx.preview ? "[ICODE]Empty heading[/ICODE]" : "";
      const al = b.align || "CENTER";
      return `[${al}]${lines.join("\n")}[/${al}]`;
    }

    case "paragraph": {
      let txt = (b.text || "").replace(/\r/g, "");
      if (!txt.trim()) return ctx.preview ? "[ICODE]Empty text[/ICODE]" : "";
      if (b.bold) txt = `[B]${txt}[/B]`;
      if (b.italic) txt = `[I]${txt}[/I]`;
      const col = resolveColor(b.color, t);
      if (col) txt = `[COLOR=${col}]${txt}[/COLOR]`;
      const styled = `[FONT=${b.font || bf}][SIZE=${b.size || s.bodySize || "4"}]${txt}[/SIZE][/FONT]`;
      return b.align && b.align !== "LEFT" ? `[${b.align}]${styled}[/${b.align}]` : styled;
    }

    case "image": {
      const w = widthPx(b.width);
      let tag = imageTag(b, w, ctx);
      if (!tag) return "";
      const link = contactUrl(b.link);
      if (link && imgStatus(b) !== "empty") tag = `[URL='${link}']${tag}[/URL]`;
      const al = b.align || "CENTER";
      const cap = b.caption?.trim();
      if (b.frame) {
        return `[TABLE width="100%"]\n[TR]\n[th][FONT=Courier New][SIZE=2][COLOR=#EF4444]●[/COLOR] [COLOR=#F59E0B]●[/COLOR] [COLOR=#10B981]●[/COLOR]  [COLOR=${MUTED}]${cap || ctx.acc.name}[/COLOR][/SIZE][/FONT][/th]\n[/TR]\n[TR]\n[td][${al}]${tag}[/${al}][/td]\n[/TR]\n[/TABLE]`;
      }
      const capLine = cap ? `\n[FONT=Courier New][SIZE=2][COLOR=${MUTED}]${cap}[/COLOR][/SIZE][/FONT]` : "";
      return `[${al}]${tag}${capLine}[/${al}]`;
    }

    case "gallery": {
      const items = (b.items || []).filter(it => imgStatus(it) !== "empty" || ctx.preview);
      if (!items.length) return ctx.preview ? `[CENTER][ICODE]▦ Empty gallery: add images in the settings panel[/ICODE][/CENTER]` : "";
      const w = Number(b.thumbWidth) || 280;
      const head = b.title?.trim() ? `[CENTER][FONT=Courier New][SIZE=2][COLOR=${t.secondary}]— ${b.title.trim().toUpperCase()} —[/COLOR][/SIZE][/FONT][/CENTER]\n` : "";
      const capOf = it => it.caption?.trim() ? `\n[FONT=Courier New][SIZE=2][COLOR=${MUTED}]${it.caption.trim()}[/COLOR][/SIZE][/FONT]` : "";
      if (b.layout === "spoiler") {
        const inner = items.map((it, i) => `[CENTER]${imageTag(it, null, ctx, "Image " + (i + 1))}${capOf(it)}[/CENTER]`).join("\n\n");
        return `[SPOILER="${bbAttr(b.title || "View screenshots")} (${items.length})"]\n${inner}\n[/SPOILER]`;
      }
      if (b.layout === "stack") {
        return head + items.map((it, i) => `[CENTER]${imageTag(it, null, ctx, "Image " + (i + 1))}${capOf(it)}[/CENTER]`).join("\n\n");
      }
      const cols = Math.min(b.layout === "3col" ? 3 : 2, items.length);
      const cell = (it, n) => `[td][CENTER]${imageTag(it, w, ctx, "Image " + n)}${capOf(it)}[/CENTER][/td]`;
      const full = items.length - (items.length % cols);
      const rows = [];
      for (let i = 0; i < full; i += cols) rows.push(`[TR]\n${items.slice(i, i + cols).map((it, j) => cell(it, i + j + 1)).join("\n")}\n[/TR]`);
      let out = rows.length ? `[TABLE width="100%"]\n${rows.join("\n")}\n[/TABLE]` : "";
      // leftover images (odd count) go in their own centered row — no empty cells
      const left = items.slice(full);
      if (left.length) {
        const lt = `[TABLE]\n[TR]\n${left.map((it, j) => cell(it, full + j + 1)).join("\n")}\n[/TR]\n[/TABLE]`;
        out = out ? `${out}\n${lt}` : lt;
      }
      return head + out;
    }

    case "comparison": {
      const headers = b.headers || [];
      if (!headers.length) return "";
      if (b.style === "plain") {
        const ht = b.headTag === "td" ? "td" : "th";
        const ttl = b.title?.trim() ? `[CENTER][FONT=Courier New][SIZE=2][COLOR=${t.primary}]— ${b.title.trim().toUpperCase()} —[/COLOR][/SIZE][/FONT][/CENTER]\n` : "";
        const head = `[TR]\n${headers.map(h => `[${ht}]${String(h ?? "").trim()}[/${ht}]`).join("\n")}\n[/TR]`;
        const body = (b.rows || []).map(r => `[TR]\n${headers.map((_, ci) => `[td]${String(r[ci] ?? "").trim()}[/td]`).join("\n")}\n[/TR]`).join("\n");
        return `${ttl}[TABLE${b.tableAttr || ""}]\n${head}${body ? "\n" + body : ""}\n[/TABLE]`;
      }
      const hi = Number.isInteger(b.highlightCol) ? b.highlightCol : -1;
      const title = b.title?.trim() ? `[CENTER][FONT=Courier New][SIZE=2][COLOR=${t.primary}]— ${b.title.trim().toUpperCase()} —[/COLOR][/SIZE][/FONT][/CENTER]\n` : "";
      const fmtCell = (c, ci) => {
        const v = String(c ?? "").trim();
        const low = v.toLowerCase();
        if (/^(✔|✓|yes|y|true|included|☑)$/i.test(v)) return `[CENTER][B][COLOR=${t.accent}]✔[/COLOR][/B][/CENTER]`;
        if (/^(✘|✗|x|no|n|false|-|—|–)$/i.test(v)) return `[CENTER][COLOR=#EF4444]✘[/COLOR][/CENTER]`;
        if (ci === 0) return `[B]${v}[/B]`;
        if (ci === hi && v) return `[CENTER][B][COLOR=${t.primary}]${v}[/COLOR][/B][/CENTER]`;
        return low ? `[CENTER]${v}[/CENTER]` : "";
      };
      const th = headers.map((h, i) => `[th]${i === 0 ? "" : "[CENTER]"}[FONT=Courier New][COLOR=${i === hi ? t.primary : t.secondary}]${i === hi ? "★ " : ""}${String(h).toUpperCase()}[/COLOR][/FONT]${i === 0 ? "" : "[/CENTER]"}[/th]`).join("\n");
      const rows = (b.rows || []).map(r => `[TR]\n${headers.map((_, ci) => `[td]${fmtCell(r[ci], ci)}[/td]`).join("\n")}\n[/TR]`).join("\n");
      return `${title}[TABLE width="100%"]\n[TR]\n${th}\n[/TR]\n${rows}\n[/TABLE]`;
    }

    case "pricing": {
      const tiers = (b.tiers || []).filter(tr => tr.name?.trim() || tr.price?.trim());
      if (!tiers.length) return ctx.preview ? "[ICODE]Pricing table: add a package[/ICODE]" : "";
      const layout = b.layout || s.pricingLayout || "columns";
      const title = b.title?.trim() ? `[CENTER][FONT=Courier New][SIZE=2][COLOR=${t.primary}]— ${b.title.trim().toUpperCase()} —[/COLOR][/SIZE][/FONT][/CENTER]\n` : "";
      const note = b.note?.trim() ? `\n[CENTER][FONT=${bf}][SIZE=2][COLOR=${MUTED}]${b.note.trim()}[/COLOR][/SIZE][/FONT][/CENTER]` : "";
      const det = tr => detailLines(tr.details).map(l => `[COLOR=${t.accent}]✔[/COLOR] ${l}`).join("\n");
      if (layout === "stacked") {
        const rows = tiers.map(tr => {
          const c = tr.featured ? t.primary : t.secondary;
          const star = tr.featured ? ` [ICODE]★ POPULAR[/ICODE]` : "";
          const d = det(tr);
          const dd = d ? `\n[SIZE=3]${d}[/SIZE]` : "";
          const url = contactUrl(tr.ctaUrl);
          const cta = tr.ctaText?.trim() ? (url ? `\n[URL='${url}'][B][COLOR=${t.accent}]▸ ${tr.ctaText.trim()}[/COLOR][/B][/URL]` : `\n[B][COLOR=${t.accent}]▸ ${tr.ctaText.trim()}[/COLOR][/B]`) : "";
          return `[TR]\n[td][FONT=${bf}][SIZE=4][B][COLOR=${c}]${tr.name}[/COLOR][/B][/SIZE]${star}${dd}[/FONT][/td]\n[td][RIGHT][FONT=${hf}][SIZE=6][B][COLOR=${t.accent}]${tr.price}[/COLOR][/B][/SIZE][/FONT]${cta}[/RIGHT][/td]\n[/TR]`;
        }).join("\n");
        return `${title}[TABLE width="100%"]\n[TR]\n[th][FONT=Courier New]PACKAGE[/FONT][/th]\n[th][RIGHT][FONT=Courier New]PRICE[/FONT][/RIGHT][/th]\n[/TR]\n${rows}\n[/TABLE]${note}`;
      }
      const th = tiers.map(tr => `[th][CENTER][FONT=Courier New][SIZE=3][COLOR=${tr.featured ? t.primary : t.secondary}]${tr.featured ? "★ " : ""}${(tr.name || "").toUpperCase()}${tr.featured ? " ★" : ""}[/COLOR][/SIZE][/FONT][/CENTER][/th]`).join("\n");
      const prices = tiers.map(tr => `[td][CENTER][FONT=${hf}][SIZE=6][B][COLOR=${tr.featured ? t.primary : t.accent}]${tr.price || ""}[/COLOR][/B][/SIZE][/FONT][/CENTER][/td]`).join("\n");
      const details = tiers.map(tr => `[td][FONT=${bf}][SIZE=3]${det(tr)}[/SIZE][/FONT][/td]`).join("\n");
      const hasDetails = tiers.some(tr => tr.details?.trim());
      const hasCta = tiers.some(tr => tr.ctaText?.trim());
      const ctas = hasCta ? `\n[TR]\n${tiers.map(tr => {
        if (!tr.ctaText?.trim()) return "[td][/td]";
        const inner = `[FONT=Courier New][SIZE=3][B][COLOR=${tr.featured ? t.primary : t.secondary}]【 ${tr.ctaText.trim()} 】[/COLOR][/B][/SIZE][/FONT]`;
        const url = contactUrl(tr.ctaUrl);
        return `[td][CENTER]${url ? `[URL='${url}']${inner}[/URL]` : inner}[/CENTER][/td]`;
      }).join("\n")}\n[/TR]` : "";
      return `${title}[TABLE width="100%"]\n[TR]\n${th}\n[/TR]\n[TR]\n${prices}\n[/TR]${hasDetails ? `\n[TR]\n${details}\n[/TR]` : ""}${ctas}\n[/TABLE]${note}`;
    }

    case "features": {
      const items = (b.items || []).map(x => String(x).trim()).filter(Boolean);
      if (!items.length) return ctx.preview ? "[ICODE]Feature box: add items[/ICODE]" : "";
      const layout = b.layout || s.featuresLayout || "grid";
      const head = b.title?.trim() ? `[CENTER][FONT=Courier New][SIZE=2][COLOR=${t.primary}]— ${b.title.trim().toUpperCase()} —[/COLOR][/SIZE][/FONT][/CENTER]\n` : "";
      const fmt = it => { const td = splitTitleDetail(it); return td ? `[B]${td.title}[/B] — ${td.detail}` : it; };
      if (layout === "grid" && items.length >= 2) {
        const rows = [];
        for (let i = 0; i < items.length; i += 2) {
          const c1 = `[FONT=${bf}][SIZE=3][B][COLOR=${t.primary}]◆[/COLOR][/B] ${fmt(items[i])}[/SIZE][/FONT]`;
          const c2 = items[i + 1] ? `[FONT=${bf}][SIZE=3][B][COLOR=${t.secondary}]◆[/COLOR][/B] ${fmt(items[i + 1])}[/SIZE][/FONT]` : "";
          rows.push(`[TR]\n[td]${c1}[/td]\n[td]${c2}[/td]\n[/TR]`);
        }
        return `${head}[TABLE width="100%"]\n${rows.join("\n")}\n[/TABLE]`;
      }
      if (layout === "spec") {
        const body = items.map(it => `[COLOR=${t.accent}]✔[/COLOR]  ${fmt(it)}`).join("\n");
        return `[TABLE width="100%"]\n[TR]\n[th][FONT=Courier New][SIZE=2][COLOR=${t.primary}]■ ${(b.title || "FEATURES").toUpperCase()}[/COLOR][/SIZE][/FONT][/th]\n[/TR]\n[TR]\n[td][FONT=${bf}][SIZE=3]${body}[/SIZE][/FONT][/td]\n[/TR]\n[/TABLE]`;
      }
      if (layout === "numbered") {
        const body = items.map((it, i) => `[FONT=${hf}][SIZE=5][B][COLOR=${t.primary}]${String(i + 1).padStart(2, "0")}[/COLOR][/B][/SIZE][/FONT]  [FONT=${bf}][SIZE=3]${fmt(it)}[/SIZE][/FONT]`).join("\n");
        return `${head}[TABLE width="100%"]\n[TR]\n[td]${body}[/td]\n[/TR]\n[/TABLE]`;
      }
      return `${head}[FONT=${bf}][SIZE=${s.bodySize || "4"}]${items.map(it => `[B][COLOR=${t.primary}]▸[/COLOR][/B] ${fmt(it)}`).join("\n")}[/SIZE][/FONT]`;
    }

    case "service": {
      const title = (b.title || "").trim();
      const price = b.price?.trim() ? `   [COLOR=${t.accent}][B]${b.price.trim()}[/B][/COLOR]` : "";
      const bullets = (b.bullets || []).map(x => String(x).trim()).filter(Boolean).map(x => `[COLOR=${t.accent}]▸[/COLOR] ${x}`).join("\n");
      const desc = (b.description || "").trim();
      const body = [desc, bullets].filter(Boolean).join("\n\n");
      const hasImg = imgStatus(b.image) !== "empty";
      const head = `[FONT=${hf}][SIZE=5][B][COLOR=${t.primary}]${b.icon ? b.icon + " " : ""}${title}[/COLOR][/B][/SIZE][/FONT]${price}`;
      if (b.layout === "split" && hasImg) {
        const img = imageTag(b.image, 320, ctx);
        return `[TABLE width="100%"]\n[TR]\n[td][CENTER]${img}[/CENTER][/td]\n[td]${head}\n[FONT=${bf}][SIZE=3]${body}[/SIZE][/FONT][/td]\n[/TR]\n[/TABLE]`;
      }
      const img = hasImg ? `[CENTER]${imageTag(b.image, null, ctx)}[/CENTER]\n` : "";
      return `[TABLE width="100%"]\n[TR]\n[th]${head}[/th]\n[/TR]\n[TR]\n[td]${img}[FONT=${bf}][SIZE=3]${body}[/SIZE][/FONT][/td]\n[/TR]\n[/TABLE]`;
    }

    case "highlight": {
      const tone = TONES[b.tone] || TONES.brand;
      const c = tone.color || t.primary;
      const title = b.title?.trim() ? `[COLOR=${c}][B]${tone.icon}  ${b.title.trim().toUpperCase()}[/B][/COLOR]` : "";
      const text = (b.text || "").trim();
      const body = text ? `[FONT=${bf}][SIZE=3]${text}[/SIZE][/FONT]` : "";
      if (b.variant === "quote") return `[QUOTE]\n${[title, body].filter(Boolean).join("\n")}\n[/QUOTE]`;
      if (b.variant === "banner") {
        const bar = `[COLOR=${c}]▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬[/COLOR]`;
        const big = b.title?.trim() ? `[FONT=${hf}][SIZE=5][B][COLOR=${c}]${b.title.trim()}[/COLOR][/B][/SIZE][/FONT]` : "";
        return `[CENTER]${bar}\n${[big, body].filter(Boolean).join("\n")}\n${bar}[/CENTER]`;
      }
      return `[TABLE width="100%"]\n[TR]\n[td]${[title, body].filter(Boolean).join("\n")}[/td]\n[/TR]\n[/TABLE]`;
    }

    case "divider": {
      const st = b.style || s.divider || "solid";
      const styles = {
        solid: `[COLOR=${t.primary}]━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━[/COLOR]`,
        prism: `[COLOR=${t.primary}]░▒▓[/COLOR][COLOR=${t.secondary}]━━━━━━━━[/COLOR]  ✦  [COLOR=${t.secondary}]━━━━━━━━[/COLOR][COLOR=${t.primary}]▓▒░[/COLOR]`,
        diamond: `[COLOR=${t.primary}]━━━━━━[/COLOR][COLOR=${t.secondary}]━━━━━━[/COLOR]  ◆  [COLOR=${t.secondary}]━━━━━━[/COLOR][COLOR=${t.primary}]━━━━━━[/COLOR]`,
        sparkle: `[COLOR=${t.primary}]─────[/COLOR][COLOR=${t.secondary}]─────[/COLOR] ⋆⋅☆⋅⋆ [COLOR=${t.secondary}]─────[/COLOR][COLOR=${t.primary}]─────[/COLOR]`,
        bar: `[COLOR=${t.primary}]▬▬▬▬▬▬▬▬▬▬▬▬  ✦  ▬▬▬▬▬▬▬▬▬▬▬▬[/COLOR]`,
        dots: `[COLOR=${t.primary}]•  •  •[/COLOR]  [COLOR=${t.secondary}]•  •  •[/COLOR]  [COLOR=${t.accent}]•  •  •[/COLOR]`,
        wave: `[COLOR=${t.primary}]～～～～～～[/COLOR][COLOR=${t.secondary}]～～～～～～[/COLOR][COLOR=${t.accent}]～～～～～～[/COLOR]`
      };
      return `[CENTER]${styles[st] || styles.solid}[/CENTER]`;
    }

    case "cta": {
      const st = b.style || s.cta || "block";
      const lbl = (b.label || "ORDER NOW").toUpperCase();
      let framed;
      if (st === "bracket") framed = `[FONT=Courier New][SIZE=5][B][COLOR=${t.primary}]【  ${lbl}  】[/COLOR][/B][/SIZE][/FONT]`;
      else if (st === "arrow") framed = `[FONT=Arial][SIZE=5][B][COLOR=${t.accent}]➜  ${lbl}  ➜[/COLOR][/B][/SIZE][/FONT]`;
      else if (st === "pill") framed = `[FONT=Arial][SIZE=5][B][COLOR=${t.primary}]( ${lbl} )[/COLOR][/B][/SIZE][/FONT]`;
      else if (st === "table") framed = `[FONT=Arial][SIZE=5][B][COLOR=${t.primary}]  ${lbl}  [/COLOR][/B][/SIZE][/FONT]`;
      else framed = `[FONT=Courier New][SIZE=5][B][COLOR=${t.primary}]▛▀▀  ${lbl}  ━━➤  ▀▀▜[/COLOR][/B][/SIZE][/FONT]`;
      const url = contactUrl(b.url);
      const link = url ? `[URL='${url}']${framed}[/URL]` : framed;
      const sub = b.subtext?.trim() ? `\n[FONT=Courier New][SIZE=2][COLOR=${MUTED}]${b.subtext.trim()}[/COLOR][/SIZE][/FONT]` : "";
      if (st === "table") return `[TABLE]\n[TR]\n[th][CENTER]${link}[/CENTER][/th]\n[/TR]\n[/TABLE]${sub ? `\n[CENTER]${sub.trim()}[/CENTER]` : ""}`;
      return `[CENTER]${link}${sub}[/CENTER]`;
    }

    case "spoiler": {
      const items = (b.items || []).filter(it => imgStatus(it) !== "empty" || ctx.preview);
      const legacy = b.imageUrl?.trim() ? [`[CENTER][IMG]${normalizeImageUrl(b.imageUrl)}[/IMG][/CENTER]`] : [];
      const cap = it => it.caption?.trim() ? `\n[FONT=Courier New][SIZE=2][COLOR=${MUTED}]${it.caption.trim()}[/COLOR][/SIZE][/FONT]` : "";
      const imgs = [...items.map((it, i) => `[CENTER]${imageTag(it, null, ctx, "Image " + (i + 1))}${cap(it)}[/CENTER]`), ...legacy].join("\n\n");
      const text = (b.content || "").trim();
      const body = [b.imagePos === "above" ? imgs : text, b.imagePos === "above" ? text : imgs].filter(Boolean).join("\n\n");
      return alignSpoiler(`[SPOILER="${bbAttr(b.title || "Details")}"]\n${spoilerBody(body, b.align, b.textAlign)}\n[/SPOILER]`, b.align);
    }

    case "quote": {
      if (!b.text?.trim()) return ctx.preview ? "[ICODE]Empty quote[/ICODE]" : "";
      const open = b.author?.trim() ? `[QUOTE="${bbAttr(b.author.trim())}"]` : `[QUOTE]`;
      const inner = `[FONT=${hf}][SIZE=4][I]${b.text.trim()}[/I][/SIZE][/FONT]`;
      const aligned = b.align === "CENTER" ? `[CENTER]${inner}[/CENTER]` : inner;
      return `${open}\n${aligned}\n[/QUOTE]`;
    }

    case "spacer":
      return "​" + "\n".repeat(Math.max(0, (Number(b.lines) || 1) - 1));

    case "faq": {
      const items = (b.items || []).filter(it => (it.q || "").trim());
      if (!items.length) return ctx.preview ? "[ICODE]FAQ: add questions[/ICODE]" : "";
      const head = b.title?.trim() ? `[CENTER][FONT=Courier New][SIZE=2][COLOR=${t.primary}]— ${b.title.trim().toUpperCase()} —[/COLOR][/SIZE][/FONT][/CENTER]\n` : "";
      if (b.layout === "list") {
        return head + items.map(it => `[FONT=${bf}][SIZE=3][B][COLOR=${t.primary}]Q:[/COLOR] ${it.q.trim()}[/B]\n[COLOR=${t.accent}]A:[/COLOR] ${(it.a || "").trim()}[/SIZE][/FONT]`).join("\n\n");
      }
      return head + alignSpoiler(items.map(it => `[SPOILER="${bbAttr(it.q.trim())}"]\n${spoilerBody((it.a || "").trim(), b.align, b.textAlign)}\n[/SPOILER]`).join("\n"), b.align);
    }

    case "custom":
      return (b.bbcode || "").trim();

    default:
      return "";
  }
}

export function makeCtx(acc, preview) { return { acc, t: acc.theme, s: acc.style, preview, localImages: 0 }; }

export function compileThread(acc, preview = false) {
  const ctx = makeCtx(acc, preview);
  const parts = acc.blocks.map(b => compileBlock(b, ctx)).filter(x => x !== "");
  let out = parts.join("\n\n");
  out = out.replace(/​/g, "");
  return { bbcode: out, localImages: ctx.localImages };
}

export function exportBBCode(acc) {
  if (acc.manualBBCode !== null && acc.manualBBCode !== undefined) return { bbcode: acc.manualBBCode, localImages: 0, manual: true };
  return compileThread(acc, false);
}

export const XF_SIZES = { "1": "9px", "2": "10px", "3": "12px", "4": "15px", "5": "18px", "6": "22px", "7": "26px" };

export function unq(s) { s = (s || "").trim(); return s.replace(/^(&quot;|')/, "").replace(/(&quot;|')$/, "").trim(); }

export function safeHref(u) {
  u = unq(u);
  const raw = u.replace(/&amp;/g, "&");
  if (/^(https?:|mailto:|tg:)/i.test(raw)) return u;
  if (/^www\./i.test(raw)) return "https://" + u;
  return "#";
}

export function safeSrc(u) {
  u = (u || "").trim();
  const raw = u.replace(/&amp;/g, "&");
  if (/^https?:\/\//i.test(raw) || /^data:image\//i.test(raw)) return u;
  return "";
}

export function safeColor(c) { c = unq(c); return /^#[0-9a-f]{3,8}$/i.test(c) || /^rgba?\([\d\s,.%]+\)$/i.test(c) || /^[a-z]{3,20}$/i.test(c) ? c : "inherit"; }

export function safeFont(f) { return unq(f).replace(/[^\w\s-]/g, ""); }

export function loopReplace(html, re, fn, max = 60) {
  let g = 0;
  while (re.test(html) && g++ < max) { re.lastIndex = 0; html = html.replace(re, fn); re.lastIndex = 0; }
  return html;
}

export function renderBBCode(raw) {
  let html = escapeHtml(raw);
  const stash = [];
  const keep = s => { stash.push(s); return `%%ST_${stash.length - 1}%%`; };

  html = html.replace(/\[CODE(?:=[^\]]*)?\]([\s\S]*?)\[\/CODE\]/gi, (_, c) => keep(`<div class="bbCode">${c.replace(/^\n/, "")}</div>`));
  html = html.replace(/\[ICODE\]([\s\S]*?)\[\/ICODE\]/gi, (_, c) => keep(`<code class="bbIcode">${c}</code>`));
  html = html.replace(/\[ATTACH[^\]]*\]([\s\S]*?)\[\/ATTACH\]/gi, (_, id) => keep(`<span class="attach-chip">📎 BHW attachment #${id.trim()}</span>`));

  html = html.replace(/\[IMG([^\]]*)\]([\s\S]*?)\[\/IMG\]/gi, (_, attrs, u) => {
    const src = safeSrc(u);
    if (!src) return keep(`<span class="img-broken">⚠ Invalid image URL</span>`);
    const wm = attrs.match(/width=(?:&quot;|')?(\d+(?:px|%)?)/i);
    const st = wm ? ` style="width:${/\d$/.test(wm[1]) ? wm[1] + "px" : wm[1]};"` : "";
    return keep(`<img src="${src}"${st} referrerpolicy="no-referrer" alt="" onerror="this.outerHTML='&lt;span class=&quot;img-broken&quot;&gt;⚠ Image could not load (check the URL)&lt;/span&gt;'" />`);
  });

  html = html.replace(/\[URL=([^\]]*)\]([\s\S]*?)\[\/URL\]/gi, (_, u, t) => `<a href="${safeHref(u)}" target="_blank" rel="noopener noreferrer">${t}</a>`);
  html = html.replace(/\[URL\]([\s\S]*?)\[\/URL\]/gi, (_, u) => `<a href="${safeHref(u)}" target="_blank" rel="noopener noreferrer">${u.trim()}</a>`);
  html = html.replace(/\[EMAIL\]([\s\S]*?)\[\/EMAIL\]/gi, (_, u) => `<a href="mailto:${u.trim()}">${u.trim()}</a>`);

  // tables
  html = html.replace(/(\[\/?(?:TABLE[^\]]*|TR|TH|TD)\])[ \t]*\n+/gi, "$1");
  html = html.replace(/\n+[ \t]*(\[\/?(?:TABLE|TR|TH|TD)\])/gi, "$1");
  html = loopReplace(html, /\[TABLE([^\]]*)\]((?:(?!\[\/?TABLE)[\s\S])*?)\[\/TABLE\]/gi, (_, attrs, inner) => {
    const cls = /width=(?:&quot;|')?100%/i.test(attrs) ? ' class="full-width"' : "";
    const body = inner.replace(/\[TR\]/gi, "<tr>").replace(/\[\/TR\]/gi, "</tr>")
      .replace(/\[TH\]/gi, "<th>").replace(/\[\/TH\]/gi, "</th>")
      .replace(/\[TD\]/gi, "<td>").replace(/\[\/TD\]/gi, "</td>");
    return `<div class="bbTable"><table${cls}>${body}</table></div>`;
  }, 30);

  html = loopReplace(html, /\[LIST(=1)?\]((?:(?!\[\/?LIST)[\s\S])*?)\[\/LIST\]/gi, (_, ord, inner) => {
    const tag = ord ? "ol" : "ul";
    const items = inner.split(/\[\*\]/i).map(s => s.trim()).filter(Boolean).map(s => `<li>${s}</li>`).join("");
    return `<${tag}>${items}</${tag}>`;
  }, 20);

  html = loopReplace(html, /\[QUOTE(?:=([^\]]*))?\]((?:(?!\[\/?QUOTE)[\s\S])*?)\[\/QUOTE\]/gi, (_, auth, inner) => {
    const a = unq(auth || "").split(",")[0];
    return `<blockquote class="bbQuote">${a ? `<div style="color:var(--pv-link);font-size:12px;margin-bottom:5px;"><b>${a} said:</b></div>` : ""}${inner.replace(/^\n+|\n+$/g, "")}</blockquote>`;
  }, 20);

  html = loopReplace(html, /\[SPOILER(?:=([^\]]*))?\]((?:(?!\[\/?SPOILER)[\s\S])*?)\[\/SPOILER\]/gi, (_, title, inner) => {
    const tt = unq(title || "");
    return `<div class="bbSpoiler"><button type="button" class="bbSpoiler-btn" onclick="this.parentElement.classList.toggle('open')">${tt ? "Spoiler: " + tt : "Spoiler"}</button><div class="bbSpoiler-body">${inner.replace(/^\n+|\n+$/g, "")}</div></div>`;
  }, 20);
  html = html.replace(/\[ISPOILER\]([\s\S]*?)\[\/ISPOILER\]/gi, (_, inner) => `<span class="bbIspoiler" onclick="this.classList.toggle('revealed')"><span>${inner}</span></span>`);

  html = loopReplace(html, /\[FONT=([^\]]*)\]((?:(?!\[\/?FONT)[\s\S])*?)\[\/FONT\]/gi, (_, f, i) => `<span style="font-family:'${safeFont(f)}', sans-serif">${i}</span>`, 80);
  html = loopReplace(html, /\[SIZE=(?:&quot;|')?([1-7])(?:&quot;|')?\]((?:(?!\[\/?SIZE)[\s\S])*?)\[\/SIZE\]/gi, (_, s, i) => `<span style="font-size:${XF_SIZES[s]};line-height:1.35">${i}</span>`, 80);
  html = loopReplace(html, /\[COLOR=([^\]]*)\]((?:(?!\[\/?COLOR)[\s\S])*?)\[\/COLOR\]/gi, (_, c, i) => `<span style="color:${safeColor(c)}">${i}</span>`, 60);

  html = html
    .replace(/\[B\]/gi, "<strong>").replace(/\[\/B\]/gi, "</strong>")
    .replace(/\[I\]/gi, "<em>").replace(/\[\/I\]/gi, "</em>")
    .replace(/\[U\]/gi, "<u>").replace(/\[\/U\]/gi, "</u>")
    .replace(/\[S\]/gi, "<s>").replace(/\[\/S\]/gi, "</s>")
    .replace(/\[HR\](\[\/HR\])?/gi, "<hr />");

  for (const al of ["CENTER", "LEFT", "RIGHT", "JUSTIFY"]) {
    const re = new RegExp(`\\[${al}\\]\\n?((?:(?!\\[\\/?${al}\\])[\\s\\S])*?)\\n?\\[\\/${al}\\]`, "gi");
    html = loopReplace(html, re, (_, inner) => `<div style="text-align:${al.toLowerCase()}">${inner}</div>`, 20);
  }
  html = html.replace(/\[INDENT(?:=\d)?\]([\s\S]*?)\[\/INDENT\]/gi, '<div style="margin-left:20px">$1</div>');

  html = html.replace(/\n/g, "<br>");
  html = html.replace(/(<\/(?:div|table|blockquote|ul|ol|li|tr|td|th)>|<hr \/>)<br>/gi, "$1");
  html = html.replace(/<br>(<(?:div|table|blockquote|ul|ol|hr))/gi, "$1");

  html = html.replace(/%%ST_(\d+)%%/g, (_, i) => stash[+i]);
  return emojiToImages(html);
}

// BHW (XenForo) shows emoji as JoyPixels images, 1.467× the text size. The preview does the same so it
// looks like the real post. File names: code points in hex, without the U+FE0F marker (keycaps keep 20E3).
export const JOYPIXELS_BASE = "https://cdn.jsdelivr.net/gh/joypixels/emoji-assets@master/png/64/";
export function joypixelsUrl(g) {
  const cps = [...String(g)].map(c => c.codePointAt(0)).filter(cp => cp !== 0xfe0f);
  return JOYPIXELS_BASE + cps.map(cp => cp.toString(16).padStart(4, "0")).join("-") + ".png";
}
export function isEmojiGrapheme(g) {
  return /\p{Extended_Pictographic}/u.test(g) || /\u20E3/.test(g);
}
const emojiImg = g => `<img class="bb-emoji" src="${joypixelsUrl(g)}" alt="${g}" draggable="false" onerror="this.replaceWith(this.alt)">`;
// swap emoji in the text (not inside tags, code or preformatted blocks) for BHW-style images
export function emojiToImages(html) {
  if (!/[\u00a9\u00ae\u2000-\u3300\ud83c-\ud83e]/.test(html)) return html;
  let skip = 0;
  const divs = []; // which open <div>s are code blocks
  // a tag ends at the first ">" that isn't inside a quoted attribute
  return html.split(/(<(?:[^>"']|"[^"]*"|'[^']*')*>)/).map(part => {
    if (part.startsWith("<")) {
      if (/^<(pre|code|textarea)\b/i.test(part)) skip++;
      else if (/^<\/(pre|code|textarea)>/i.test(part)) skip = Math.max(0, skip - 1);
      else if (/^<div\b/i.test(part)) { const code = /class="bbCode"/.test(part); divs.push(code); if (code) skip++; }
      else if (/^<\/div>/i.test(part) && divs.pop()) skip = Math.max(0, skip - 1);
      return part;
    }
    if (skip || !part) return part;
    return graphemes(part).map(g => isEmojiGrapheme(g) ? emojiImg(g) : g).join("");
  }).join("");
}

export const SUPA_SQL = `-- BHW Thread Builder — run once in Supabase → SQL Editor
create table if not exists public.bhw_threads (
  id           text primary key,
  account_slot int,
  account_name text,
  title        text,
  thread_title text,
  is_template  boolean default false,
  blocks       jsonb not null default '[]'::jsonb,
  bbcode       text,
  created_at   timestamptz default now(),
  updated_at   timestamptz default now()
);

create table if not exists public.bhw_accounts (
  slot       int primary key,
  data       jsonb not null,
  updated_at timestamptz default now()
);

-- newer Supabase projects don't give the anon role access to new tables automatically
grant usage on schema public to anon;
grant select, insert, update, delete on public.bhw_threads  to anon;
grant select, insert, update, delete on public.bhw_accounts to anon;

alter table public.bhw_threads  enable row level security;
alter table public.bhw_accounts enable row level security;

drop policy if exists "bhw builder anon access" on public.bhw_threads;
create policy "bhw builder anon access" on public.bhw_threads
  for all to anon using (true) with check (true);

drop policy if exists "bhw builder anon access" on public.bhw_accounts;
create policy "bhw builder anon access" on public.bhw_accounts
  for all to anon using (true) with check (true);

-- Public image bucket (gives BHW-ready image URLs)
insert into storage.buckets (id, name, public)
values ('bhw-images', 'bhw-images', true)
on conflict (id) do nothing;

drop policy if exists "bhw images read"   on storage.objects;
drop policy if exists "bhw images upload" on storage.objects;
drop policy if exists "bhw images update" on storage.objects;
create policy "bhw images read"   on storage.objects for select to anon using (bucket_id = 'bhw-images');
create policy "bhw images upload" on storage.objects for insert to anon with check (bucket_id = 'bhw-images');
create policy "bhw images update" on storage.objects for update to anon using (bucket_id = 'bhw-images');
`;

export function normalizeSupaUrl(u) {
  u = (u || "").trim();
  if (!u) return "";
  let m = u.match(/supabase\.com\/dashboard\/project\/([a-z0-9]{15,})/i);
  if (m) return `https://${m[1]}.supabase.co`;
  if (/^[a-z0-9]{15,}$/i.test(u)) return `https://${u}.supabase.co`;
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  return u.replace(/\/+$/, "").replace(/\/(rest|storage)\/v1.*$/, "");
}

export function jwtRole(k) {
  try { const p = k.split(".")[1]; return JSON.parse(atob(p.replace(/-/g, "+").replace(/_/g, "/"))).role || ""; } catch { return ""; }
}

export function keyProblem(k) {
  k = (k || "").trim();
  if (!k) return "";
  if (k.startsWith("sb_secret_") || jwtRole(k) === "service_role") return "This is your SECRET service_role key. Use the anon / publishable key instead (Project Settings → API Keys). Reset the secret key if you've shared it anywhere.";
  return "";
}

export const BRANDING_KEYS = ["name", "rank", "userTitle", "logo", "contact", "website", "notes", "theme", "style", "prevUrls", "prevBBCode", "services", "mascots", "threadOrder"];

export function brandingOf(acc) { const o = {}; BRANDING_KEYS.forEach(k => o[k] = clone(acc[k] ?? "")); return o; }

export function contentKey(blocks) { return JSON.stringify((blocks || []).map(({ id, ...rest }) => rest)); }

// Same thread content? Compares sections and the thread title, ignoring section ids and the order of fields
// (the database hands JSON back with its keys reordered, so a plain string compare would see changes that aren't there).
function stableJson(v) {
  if (Array.isArray(v)) return "[" + v.map(stableJson).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + stableJson(v[k])).join(",") + "}";
  return JSON.stringify(v ?? null);
}
export function threadKey(blocks, threadTitle) {
  const bs = (blocks || []).map(b => normalizeBlock(clone(b))).filter(Boolean).map(({ id, ...rest }) => rest);
  return stableJson(bs) + "\u0000" + String(threadTitle || "").trim();
}
export function sameThreadContent(a, b) { return threadKey(a?.blocks, a?.threadTitle) === threadKey(b?.blocks, b?.threadTitle); }
// short fingerprint of a thread's content (cyrb53), so the app can remember a version without storing a second copy
export function threadHash(x) {
  const str = threadKey(x?.blocks, x?.threadTitle);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

export function dataUrlToBlob(d) {
  const [head, b64] = d.split(",");
  const mime = (head.match(/data:([^;]+)/) || [])[1] || "image/png";
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export const SHEET_FIELDS = [
  ["", "— ignore —"], ["name", "Account name"], ["rank", "Rank"], ["userTitle", "User title"], ["logo", "Logo URL"],
  ["primary", "Primary color"], ["secondary", "Secondary color"], ["accent", "Accent color"], ["colors", "Colors (list)"],
  ["font", "Font"], ["prevUrls", "Thread URLs"], ["contact", "Contact"], ["website", "Website"], ["notes", "Notes"]
];

export function sheetCsvUrl(u) {
  u = (u || "").trim();
  if (!u) return "";
  if (/output=csv|format=csv|tqx=out:csv/.test(u)) return u;
  const id = (u.match(/\/spreadsheets\/d\/([\w-]{20,})/) || [])[1];
  if (!id) return "";
  const gid = (u.match(/[#&?]gid=(\d+)/) || [])[1];
  return `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv${gid ? `&gid=${gid}` : ""}`;
}

export function parseDelimited(text) {
  const delim = text.split("\n")[0].includes("\t") ? "\t" : ",";
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map(r => r.map(x => x.trim())).filter(r => r.some(Boolean));
}

export function guessField(h) {
  h = (h || "").toLowerCase();
  if (/logo|avatar|icon|image/.test(h)) return "logo";
  if (/primary|main ?colou?r|colou?r ?1|brand ?colou?r/.test(h)) return "primary";
  if (/secondary|colou?r ?2/.test(h)) return "secondary";
  if (/accent|colou?r ?3/.test(h)) return "accent";
  if (/colou?rs|palette|theme/.test(h)) return "colors";
  if (/font|typo/.test(h)) return "font";
  if (/thread|post|bhw ?(url|link)|previous|reference/.test(h)) return "prevUrls";
  if (/telegram|contact|skype|discord|whatsapp|e-?mail/.test(h)) return "contact";
  if (/web|site|domain/.test(h)) return "website";
  if (/user ?title/.test(h)) return "userTitle";
  if (/rank|badge|status|level/.test(h)) return "rank";
  if (/name|account|user|handle|brand/.test(h)) return "name";
  if (/note|service|niche|descr|about/.test(h)) return "notes";
  if (/url|link/.test(h)) return "prevUrls";
  return "";
}

export function prepareSheet(rows) {
  if (!rows.length) throw new Error("The sheet looks empty");
  // detect transposed sheets (field labels down the first column, accounts across)
  const firstColHits = rows.map(r => guessField(r[0])).filter(Boolean).length;
  const firstRowHits = rows[0].map(guessField).filter(Boolean).length;
  if (firstColHits >= 2 && firstColHits > firstRowHits) {
    const width = Math.max(...rows.map(r => r.length));
    const t = [];
    for (let c = 0; c < width; c++) t.push(rows.map(r => r[c] || ""));
    rows = t;
  }
  let headers = rows[0];
  let body = rows.slice(1);
  if (!headers.map(guessField).some(Boolean)) {
    // no header row — treat as plain list: col0 = name, URLs detected per cell
    headers = headers.map((_, i) => i === 0 ? "Name" : `Column ${i + 1}`);
    body = rows;
  }
  // a simple "Name ⏎ url ⏎ url" block layout (like a pasted list) — group URLs under names
  const map = headers.map(guessField);
  if (!map.includes("name")) map[0] = "name";
  return { headers, rows: body.filter(r => r.some(Boolean)), map };
}

export function parseNameUrlList(text) {
  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!lines.length || lines.some(l => l.includes("\t") || (l.includes(",") && !/^https?:/.test(l)))) return null;
  const groups = [];
  lines.forEach(l => {
    if (/^https?:\/\//i.test(l)) { if (groups.length) groups[groups.length - 1].urls.push(l); }
    else groups.push({ name: l, urls: [] });
  });
  if (!groups.length || !groups.some(g => g.urls.length)) return null;
  return { headers: ["Account name", "Thread URLs"], rows: groups.map(g => [g.name, g.urls.join("\n")]), map: ["name", "prevUrls"] };
}

export const SEED_ACCOUNTS = [
  { name: "Rebel Phantom", prevUrls: [
      "https://www.blackhatworld.com/seo/telegram-ads-account-for-sale-fresh-aged-bulk-deals-fast-delivery-verified-and-ready-to-use.1721158/",
      "https://www.blackhatworld.com/seo/rebel-phantom-quora-service-boost-your-brand-organic-growth-results-driven-brand-visibility.1781294/"] },
  { name: "ZenWolf", prevUrls: [
      "https://www.blackhatworld.com/seo/are-you-sleeping-on-reddit-traffic-dominate-reddit-now-with-zenwolfs-reddit-agency-comments-posts-at-economical-pricing-bulk.1762673/"] },
  { name: "KarmaLabs", prevUrls: [] },
  { name: "JessiPinkme", prevUrls: [
      "https://www.blackhatworld.com/seo/jessipinkme-scale-your-chrome-extension-installs-boost-visibility-ranking-upto-100k-installs-fast-tat-90-days.1794414/",
      "https://www.blackhatworld.com/seo/jessipinkmes-reddit-post-ranking-service-push-your-posts-higher-strengthen-visibility-elevate-your-reach-amplify-your-po.1787330/",
      "https://www.blackhatworld.com/seo/jessipinkme-link-building-seo-package-thai-indo-korean-link-mix-high-quality-diversified-backlinks-boost-for-any-niche.1780486/",
      "https://www.blackhatworld.com/seo/jessipinkmes-guest-post-service-ready-to-boost-rankings-fast-high-traffic-guest-posts-10k-80k-traffic-sites-do-follo.1776299/"] }
];

export const SEED_BRANDING = {
  1: { logo: "data:image/webp;base64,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", theme: { primary: "#E0BD35", secondary: "#2F5BEA", accent: "#FADD6B" }, style: { divider: "prism", cta: "block" } },
  2: { logo: "data:image/webp;base64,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", theme: { primary: "#E9372F", secondary: "#ED774E", accent: "#E2BA8E" }, style: { divider: "diamond", cta: "bracket" } },
  3: { logo: "data:image/webp;base64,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", theme: { primary: "#2B74D6", secondary: "#DF4A5C", accent: "#5FB0FF" }, style: { divider: "sparkle", cta: "table" } },
  4: { logo: "data:image/webp;base64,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", theme: { primary: "#FB6A27", secondary: "#0DA8AA", accent: "#FDCF46" }, style: { divider: "dots", cta: "pill" } }
};

export const SEED_VERSION = 4;

export function parsePricing(text) {
  return String(text || "").split("\n").map(l => l.trim()).filter(Boolean).map(l => {
    let parts = l.split(/\s*\|\s*|\t|\s+[-–—]\s+/).map(s => s.trim()).filter(Boolean);
    if (parts.length === 1) {
      const m = l.match(/^(.+?)[:\s]+([$€£₹]\s?[\d.,]+[kK]?\S*|[\d.,]+\s?(?:USD|\$|usd|EUR|€))(.*)$/);
      if (m) parts = [m[1], m[2], m[3].replace(/^[\s:,-]+/, "")];
    } else if (parts[0].includes(":") && parts.length >= 1) {
      const [n, p] = parts[0].split(/:\s*/);
      if (p && /[\d$€£₹]/.test(p)) parts = [n, p, ...parts.slice(1)];
    }
    const [name, price, ...rest] = parts;
    return { name: name || "Package", price: price || "", details: rest.join(", "), ctaText: "", ctaUrl: "", featured: false };
  });
}

export function parseFeatures(text) {
  const simple = [], detailed = [];
  String(text || "").split("\n").map(l => l.replace(/^[\s•*\-–—✔✓▸>]+/, "").trim()).filter(Boolean).forEach(l => {
    const td = splitTitleDetail(l);
    if (td && td.detail.length > 12) detailed.push({ title: td.title, detail: td.detail.charAt(0).toUpperCase() + td.detail.slice(1) }); else simple.push(l);
  });
  return { simple, detailed };
}

export function firstSentence(t) { const m = String(t || "").trim().match(/^(.{20,160}?[.!?])(\s|$)/); return m ? m[1] : ""; }

export function stylePreset(style) {
  switch (style) {
    case "bold": return { gradient: true, divider: "prism", cta: "block", features: "grid", pricing: "columns", headingFont: "" };
    case "clean": return { gradient: false, divider: "solid", cta: "bracket", features: "list", pricing: "stacked", headingFont: "" };
    case "premium": return { gradient: false, divider: "diamond", cta: "table", features: "spec", pricing: "columns", headingFont: "Book Antiqua" };
    default: return null;
  }
}

export function localGenerate(form, acc, images = [], variant = 0) {
  const extra = form.extra.toLowerCase();
  const p = stylePreset(form.style) || (/(punchy|bold|vibrant|flashy)/.test(extra) ? stylePreset("bold") : /(minimal|clean|simple)/.test(extra) ? stylePreset("clean") : null);
  const v = variant % 3;
  const minimal = /(minimal|short|brief|compact)/.test(extra);
  const contactLine = form.contact || acc.contact || "";
  const site = form.website || acc.website || "";
  const tg = contactLine.match(/@[\w\d_]{3,}/);
  const orderUrl = site || (tg ? tg[0] : "");
  const tiers = parsePricing(form.pricing);
  const feats = parseFeatures(form.features);
  const blocks = [];
  const D = () => { if (blocks[blocks.length - 1]?.type !== "divider") blocks.push(createBlockData("divider", { style: p?.divider || "" })); };

  // 1. hero
  const sub = firstSentence(form.desc) && firstSentence(form.desc).length < 130 ? firstSentence(form.desc) : (form.audience ? `Built for ${form.audience}` : "");
  blocks.push(createBlockData("heading", {
    kicker: form.audience ? `FOR ${form.audience.split(/[,&/]| and /i)[0].trim().toUpperCase()}` : "BHW MARKETPLACE",
    title: form.name, subtitle: sub, gradient: p ? p.gradient : null, font: p?.headingFont || "", size: form.name.length > 38 ? "6" : "7"
  }));
  // 2. banner image
  if (images.length && !/no (banner|images?)/.test(extra)) blocks.push(createBlockData("image", { ...images[0], width: "full", align: "CENTER", frame: v === 1 }));
  // 3. overview
  if (form.desc) {
    const rest = sub && form.desc.startsWith(sub) ? form.desc.slice(sub.length).trim() : form.desc;
    if (rest) {
      if (rest.length <= 420 && v !== 2) blocks.push(createBlockData("highlight", { tone: "brand", variant: "box", title: "Overview", text: rest }));
      else blocks.push(createBlockData("paragraph", { text: rest, align: "LEFT" }));
    }
  }
  D();
  // 4. services / features
  if (feats.detailed.length >= 2 && feats.detailed.length <= 5) {
    blocks.push(createBlockData("heading", { kicker: "", title: "What You Get", subtitle: "", size: "6", gradient: p ? p.gradient : null, font: p?.headingFont || "" }));
    const icons = ["◈", "⚡", "🚀", "🛡", "📈"];
    feats.detailed.forEach((d, i) => blocks.push(createBlockData("service", { icon: icons[i % icons.length], title: d.title, description: d.detail, bullets: [], price: "" })));
    if (feats.simple.length) blocks.push(createBlockData("features", { title: "Also included", items: feats.simple, layout: p?.features || "" }));
  } else {
    const items = [...feats.detailed.map(d => `${d.title}: ${d.detail}`), ...feats.simple];
    if (items.length) blocks.push(createBlockData("features", { title: "What's Included", items, layout: p?.features || (v === 2 ? "spec" : "") }));
  }
  // 5. audience
  if (form.audience && !minimal) blocks.push(createBlockData("highlight", { tone: "info", variant: v === 1 ? "quote" : "box", title: "Who this is for", text: form.audience }));
  // 6. gallery
  const rest = images.slice(1);
  if (rest.length && !/no gallery/.test(extra)) {
    blocks.push(createBlockData("gallery", { title: "Screenshots & Proof", items: rest, layout: /spoiler/.test(extra) || rest.length > 6 ? "spoiler" : rest.length === 1 ? "stack" : rest.length % 3 === 0 ? "3col" : "2col" }));
  }
  // 7. pricing
  if (tiers.length) {
    D();
    const fi = tiers.findIndex(t => /popular|best|pro|recommended|most|growth|premium/i.test(t.name));
    const feat = fi >= 0 ? fi : tiers.length >= 3 ? 1 : tiers.length - 1;
    tiers.forEach((t, i) => { t.featured = tiers.length > 1 && i === feat; t.ctaText = `Order ${t.name}`; t.ctaUrl = orderUrl; });
    const layout = /stack/.test(extra) ? "stacked" : /(column|side)/.test(extra) ? "columns" : (p?.pricing || (tiers.length > 4 ? "stacked" : ""));
    blocks.push(createBlockData("pricing", { title: "Packages & Pricing", tiers, layout, note: /custom|bulk/i.test(form.pricing + form.desc) ? "Need a custom or bulk package? Send us a message." : "" }));
    // 8. comparison (only from real package contents)
    const lists = tiers.map(t => detailLines(t.details).map(x => x.trim()));
    const union = [...new Set(lists.flat())].filter(Boolean);
    const differs = union.some(item => lists.some(l => !l.includes(item)));
    if (tiers.length >= 2 && union.length >= 3 && differs && !minimal && !/no comparison/.test(extra)) {
      blocks.push(createBlockData("comparison", { title: "Package comparison", headers: ["Included", ...tiers.map(t => t.name)], rows: union.slice(0, 12).map(item => [item, ...lists.map(l => l.includes(item) ? "✔" : "✘")]), highlightCol: feat + 1 }));
    }
  }
  // 9. how to order
  if (!minimal) {
    const steps = [
      tiers.length ? "Pick a package above." : "Tell us what you need.",
      contactLine ? `Message us (${contactLine}) with your requirements.` : "Send us a PM with your requirements.",
      "We confirm the details and get started."
    ];
    blocks.push(createBlockData("highlight", { tone: "success", variant: "box", title: "How to order", text: steps.map((s, i) => `[B]${i + 1}.[/B] ${s}`).join("\n") }));
  }
  if (form.extra && /faq/i.test(extra)) blocks.push(createBlockData("spoiler", { title: "FAQ", content: "Q: \nA: " }));
  D();
  // 10. CTA
  blocks.push(createBlockData("cta", {
    label: tg && !site ? "MESSAGE US ON TELEGRAM" : "ORDER NOW", url: orderUrl, style: p?.cta || "",
    subtext: [contactLine, site && site !== orderUrl ? site : ""].filter(Boolean).join("  ·  ") || "Send a PM to order"
  }));
  const title = form.title || `${form.name}${form.audience ? ` for ${form.audience.split(",")[0].trim()}` : ""}`.slice(0, 140);
  return { threadTitle: title, blocks, stylePatch: p };
}

export const AI_SCHEMA = `Block types (JSON objects, "type" required):
- heading: {kicker, title, subtitle, size:"5"|"6"|"7", align:"CENTER"|"LEFT"}
- paragraph: {text}  (may use XenForo BBCode inline: [B] [I] [U] [URL='..'] [COLOR=#hex])
- highlight: {tone:"brand"|"info"|"success"|"warning"|"danger", variant:"box"|"quote"|"banner", title, text}
- features: {title, layout:"grid"|"spec"|"numbered"|"list", items:[string]}  ("Title: detail" items render bold titles)
- service: {icon, title, price, description, bullets:[string], layout:"card"}
- pricing: {title, layout:"columns"|"stacked", note, tiers:[{name, price, details (comma separated), ctaText, ctaUrl, featured:boolean}]}
- comparison: {title, headers:[string], rows:[[string]], highlightCol:number}  (use "✔"/"✘" for yes/no cells)
- image: {ref:"IMG1", width:"full", align:"CENTER", caption}
- gallery: {title, layout:"2col"|"3col"|"spoiler", items:[{ref:"IMG2", caption}]}
- quote: {text, author}
- spoiler: {title, content}
- divider: {}
- spacer: {lines:1}
- cta: {label, url, subtext}`;

export const PALETTE_GROUPS = [
  ["Text", ["heading", "paragraph", "quote", "highlight"]],
  ["Sales", ["pricing", "features", "service", "comparison", "cta"]],
  ["Media", ["image", "gallery"]],
  ["Layout", ["divider", "spacer", "spoiler", "faq", "custom"]]
];

export function blockSummary(b, acc) {
  const strip = s => String(s || "").replace(/\[[^\]]+\]/g, "").replace(/\s+/g, " ").trim();
  switch (b.type) {
    case "heading": return strip(b.title) || strip(b.kicker);
    case "paragraph": return strip(b.text);
    case "image": return b.caption || (imgStatus(b) === "empty" ? "No image yet" : imgStatus(b) === "local" ? "Uploaded image" : "Image URL");
    case "gallery": return `${b.items.length} image(s) · ${b.title || ""}`;
    case "comparison": return strip(b.title) || `${b.rows.length} rows`;
    case "pricing": return `${b.tiers.length} package(s) · ${b.tiers.map(t => t.price).filter(Boolean).join(" / ")}`;
    case "features": return `${b.items.length} items · ${strip(b.title)}`;
    case "service": return strip(b.title);
    case "highlight": return strip(b.title) || strip(b.text);
    case "cta": return strip(b.label);
    case "divider": return DIVIDER_STYLES[b.style || acc?.style?.divider] || "Divider";
    case "spacer": return `${b.lines} line(s)`;
    case "spoiler": return strip(b.title) + (b.items?.length ? ` · ${b.items.length} image(s)` : "");
    case "quote": return strip(b.text);
    case "faq": return `${b.items.length} question(s)`;
    case "custom": return b.name || strip(b.bbcode);
    default: return "";
  }
}

export function collectImages(acc) {
  const out = [];
  acc.blocks.forEach(b => {
    if (b.type === "image") out.push({ item: b, block: b, label: "Image" });
    if (b.type === "gallery") b.items.forEach((it, i) => out.push({ item: it, block: b, label: `Gallery #${i + 1}` }));
    if (b.type === "service" && imgStatus(b.image) !== "empty") out.push({ item: b.image, block: b, label: `Service: ${b.title}` });
  });
  return out;
}

// Uploaded images + pasted URLs from the AI form
export function formImages(uploaded, imgUrls) {
  const urls = String(imgUrls || "").split(/\s+/).map(x => x.trim()).filter(x => /^https?:\/\//i.test(x)).map(u => ({ localData: "", url: u, attachId: "", useAttach: false, caption: "" }));
  return [...uploaded.map(x => ({ localData: x.localData || "", url: x.url || "", attachId: "", useAttach: false, caption: "" })), ...urls];
}

// =============================================================
// ACCOUNT SERVICES (what each account sells — the AI may only use these)
// =============================================================
export const SERVICE_FIELDS = ["name", "threadUrl", "pricing", "offering", "discount", "tat", "description", "audience", "features"];
export function normalizeService(s) {
  const o = { id: s?.id || uid("svc") };
  SERVICE_FIELDS.forEach(k => { o[k] = String(s?.[k] ?? "").trim(); });
  return o;
}
export function createService(over = {}) { return normalizeService({ name: "New service", ...over }); }

// From your account sheet (Dec 2026). KarmaLabs had no rows, so it starts empty.
export const SEED_SERVICES = {
  1: [
    { name: "Telegram Ads account", threadUrl: "https://www.blackhatworld.com/seo/telegram-ads-account-for-sale-fresh-aged-bulk-deals-fast-delivery-verified-and-ready-to-use.1721158/",
      pricing: "$89 per month", offering: "Telegram Ads accounts on a monthly rental basis", discount: "10% discount available", tat: "Account shared within 24 hours" },
    { name: "Quora services", threadUrl: "https://www.blackhatworld.com/seo/rebel-phantom-quora-service-boost-your-brand-organic-growth-results-driven-brand-visibility.1781294/",
      pricing: "Packages start from $30", offering: "Niche-specific question research and Quora brand mentions", discount: "Discount available for bulk orders", tat: "Depends on the order quantity" }
  ],
  2: [
    { name: "Reddit posting and commenting", threadUrl: "https://www.blackhatworld.com/seo/are-you-sleeping-on-reddit-traffic-dominate-reddit-now-with-zenwolfs-reddit-agency-comments-posts-at-economical-pricing-bulk.1762673/",
      pricing: "Packages start from $59", offering: "1 Reddit post + 3 comments", discount: "Discount available for bulk orders", tat: "7 days" }
  ],
  3: [],
  4: [
    { name: "Chrome extension installs", threadUrl: "https://www.blackhatworld.com/seo/jessipinkme-scale-your-chrome-extension-installs-boost-visibility-ranking-upto-100k-installs-fast-tat-90-days.1794414/",
      pricing: "Packages start from $199", offering: "1k Chrome extension installs", discount: "Discount available for bulk orders", tat: "Depends on the order quantity" },
    { name: "Reddit post ranking in Google forums", threadUrl: "https://www.blackhatworld.com/seo/jessipinkmes-reddit-post-ranking-service-push-your-posts-higher-strengthen-visibility-elevate-your-reach-amplify-your-po.1787330/",
      pricing: "Premium package $350", offering: "Keyword analysis + 1 SEO-optimized Reddit post + relevant subreddit posting + genuine engagement on the post + post SEO if needed", discount: "Discount available for bulk orders", tat: "2-3 weeks" },
    { name: "SEO backlinks creation", threadUrl: "https://www.blackhatworld.com/seo/jessipinkme-link-building-seo-package-thai-indo-korean-link-mix-high-quality-diversified-backlinks-boost-for-any-niche.1780486/",
      pricing: "Packages start from $199", offering: "Link-building package (see features)", discount: "Discount available for bulk orders", tat: "10-12 days",
      features: "50 web 2.0 backlinks\n30 profile links (DA 30+)\n25 social bookmarks\n7 PDF submissions\n30 EDU/GOV links\n30 high-quality comment backlinks\n20 forum links\n2 cloud bucket links\n5 podcast backlinks\n5 image submissions\nOn-page SEO audit\nFull report\n100 tier 2 backlinks" },
    { name: "Guest post services", threadUrl: "https://www.blackhatworld.com/seo/jessipinkmes-guest-post-service-ready-to-boost-rankings-fast-high-traffic-guest-posts-10k-80k-traffic-sites-do-follo.1776299/",
      pricing: "Packages start from $40", offering: "1 do-follow backlink on a high-DA guest posting website", discount: "Discount available for bulk orders", tat: "7 days" }
  ]
};
