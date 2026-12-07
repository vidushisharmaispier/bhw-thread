// Free branded graphics: drawn in the browser on a <canvas> from the account's logo, colors and AI-written text.
// No image model, no cost. Output is a PNG data URL (uploaded to Supabase Storage for a permanent link).
import { hexToRgb, rgbToHex, lerpHex, luminance } from "./core.js";
import { renderPoster, posterHeight } from "./posterGraphics.js";

export const GRAPHIC_KINDS = {
  banner:   { label: "Main banner",        w: 1200, h: 420 },
  services: { label: "Service overview",   w: 1200, h: 630 },
  features: { label: "Features",           w: 1200, h: 630 },
  packages: { label: "Packages",           w: 1200, h: 630 },
  process:  { label: "How it works",       w: 1200, h: 460 },
  cta:      { label: "Call to action",     w: 1200, h: 300 },
  faq:      { label: "FAQ poster",         w: 1200, h: 520 },
  proof:    { label: "Samples / proof",    w: 1200, h: 620 }
};
export const GRAPHIC_STYLES = { poster: "Poster (bold, textured, mascot)", premium: "Premium dark (clean, glassy)" };

const HEAD = "'Poppins', 'Segoe UI', Arial, sans-serif";
const BODY = "'Inter', 'Segoe UI', Arial, sans-serif";

export async function ensureFonts() {
  if (!document.fonts?.load) return;
  try { await Promise.all(["800 40px Poppins", "700 30px Poppins", "600 20px Inter", "400 20px Inter", "400 40px Anton"].map(f => document.fonts.load(f))); } catch {}
}

// ---------- helpers ----------
const rgba = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };
const darken = (hex, t) => lerpHex(hex, "#000000", t);
const lighten = (hex, t) => lerpHex(hex, "#FFFFFF", t);
function rng(seed) { let s = (seed * 9301 + 49297) % 233280 || 1; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }
function vivid(hex) { return luminance(hex) < 0.35 ? lighten(hex, 0.35) : hex; }

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function wrap(ctx, text, maxW) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = []; let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}
// draw text that shrinks until it fits maxLines
function fitText(ctx, text, { x, y, maxW, maxLines = 2, size = 60, min = 24, weight = 800, family = HEAD, lh = 1.12, align = "left", color = "#fff", gradient = null, measure = false }) {
  let s = size, lines;
  for (; s >= min; s -= 2) {
    ctx.font = `${weight} ${s}px ${family}`;
    lines = wrap(ctx, text, maxW);
    if (lines.length <= maxLines && lines.every(l => ctx.measureText(l).width <= maxW)) break;
  }
  ctx.font = `${weight} ${s}px ${family}`;
  lines = (lines || []).slice(0, maxLines);
  if (measure) return { height: lines.length * s * lh, size: s, lines: lines.length };
  ctx.textAlign = align; ctx.textBaseline = "top";
  lines.forEach((l, i) => {
    const ly = y + i * s * lh;
    if (gradient) {
      const wdt = ctx.measureText(l).width;
      const gx = align === "center" ? x - wdt / 2 : x;
      const g = ctx.createLinearGradient(gx, 0, gx + wdt, 0);
      g.addColorStop(0, gradient[0]); g.addColorStop(1, gradient[1]);
      ctx.fillStyle = g;
    } else ctx.fillStyle = color;
    ctx.fillText(l, x, ly);
  });
  return { height: lines.length * s * lh, size: s, lines: lines.length };
}
function loadImage(src) {
  return new Promise(resolve => {
    if (!src) return resolve(null);
    const img = new Image();
    if (!src.startsWith("data:")) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img); img.onerror = () => resolve(null);
    img.src = src;
  });
}

// ---------- background ----------
function background(ctx, W, H, t, r, style) {
  const base = darken(t.primary, 0.86);
  const base2 = darken(t.secondary, 0.82);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, base); g.addColorStop(1, base2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // glows
  const glows = [[W * (0.15 + r() * 0.2), H * (0.1 + r() * 0.3), t.primary], [W * (0.75 + r() * 0.2), H * (0.6 + r() * 0.4), t.secondary], [W * (0.45 + r() * 0.2), H * 1.1, t.accent]];
  glows.forEach(([x, y, c], i) => {
    const rad = Math.max(W, H) * (i === 2 ? 0.35 : 0.5);
    const gg = ctx.createRadialGradient(x, y, 0, x, y, rad);
    gg.addColorStop(0, rgba(vivid(c), i === 2 ? 0.18 : 0.32)); gg.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = gg; ctx.fillRect(0, 0, W, H);
  });
  // pattern
  ctx.save();
  if (style % 3 === 0) { // dot grid
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    for (let x = 20; x < W; x += 28) for (let y = 20; y < H; y += 28) { ctx.beginPath(); ctx.arc(x, y, 1.4, 0, Math.PI * 2); ctx.fill(); }
  } else if (style % 3 === 1) { // line grid
    ctx.strokeStyle = "rgba(255,255,255,0.045)"; ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  } else { // diagonal streaks
    ctx.strokeStyle = "rgba(255,255,255,0.05)"; ctx.lineWidth = 2;
    for (let x = -H; x < W; x += 36) { ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H, 0); ctx.stroke(); }
  }
  ctx.restore();
  // top accent bar
  const bar = ctx.createLinearGradient(0, 0, W, 0);
  bar.addColorStop(0, vivid(t.primary)); bar.addColorStop(0.5, vivid(t.secondary)); bar.addColorStop(1, vivid(t.accent));
  ctx.fillStyle = bar; ctx.fillRect(0, 0, W, 6);
}

function drawLogo(ctx, img, acc, x, y, size) {
  const t = acc.theme;
  ctx.save();
  ctx.shadowColor = rgba(t.primary, 0.55); ctx.shadowBlur = 28;
  ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size / 2 + 5, 0, Math.PI * 2);
  const ring = ctx.createLinearGradient(x, y, x + size, y + size);
  ring.addColorStop(0, vivid(t.primary)); ring.addColorStop(1, vivid(t.secondary));
  ctx.fillStyle = ring; ctx.fill();
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2); ctx.clip();
  if (img) ctx.drawImage(img, x, y, size, size);
  else {
    ctx.fillStyle = darken(t.primary, 0.4); ctx.fillRect(x, y, size, size);
    ctx.fillStyle = "#fff"; ctx.font = `800 ${size * 0.45}px ${HEAD}`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText((acc.name || "?")[0].toUpperCase(), x + size / 2, y + size / 2);
  }
  ctx.restore();
}

function label(ctx, text, x, y, color, align = "left") {
  ctx.font = `700 17px ${BODY}`; ctx.textAlign = align; ctx.textBaseline = "top";
  ctx.fillStyle = color; ctx.fillText(String(text || "").toUpperCase().split("").join(" "), x, y);
}
function pill(ctx, text, x, y, t, filled) {
  ctx.font = `600 17px ${BODY}`;
  const w = ctx.measureText(text).width + 34, h = 38;
  roundRect(ctx, x, y, w, h, h / 2);
  if (filled) {
    const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, vivid(t.primary)); g.addColorStop(1, vivid(t.secondary));
    ctx.fillStyle = g; ctx.fill();
  } else { ctx.fillStyle = "rgba(255,255,255,0.07)"; ctx.fill(); ctx.strokeStyle = rgba(vivid(t.accent), 0.6); ctx.lineWidth = 1.5; ctx.stroke(); }
  ctx.fillStyle = filled && luminance(t.primary) > 0.6 ? "#111" : "#fff"; ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.fillText(text, x + 17, y + h / 2 + 1);
  return w;
}
function glassCard(ctx, x, y, w, h, t, highlight) {
  ctx.save();
  if (highlight) { ctx.shadowColor = rgba(vivid(t.primary), 0.6); ctx.shadowBlur = 30; }
  roundRect(ctx, x, y, w, h, 18);
  ctx.fillStyle = highlight ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.055)"; ctx.fill();
  ctx.restore();
  roundRect(ctx, x, y, w, h, 18);
  ctx.strokeStyle = highlight ? rgba(vivid(t.primary), 0.9) : "rgba(255,255,255,0.12)"; ctx.lineWidth = highlight ? 2.5 : 1.2; ctx.stroke();
}
function footer(ctx, W, H, acc) {
  const parts = [acc.name, acc.contact].filter(Boolean).join("   •   ");
  ctx.font = `600 16px ${BODY}`; ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.textAlign = "right"; ctx.textBaseline = "bottom";
  ctx.fillText(parts, W - 36, H - 22);
}
function sectionTitle(ctx, title, W, t, y = 48) {
  label(ctx, "— " + (title || "") + " —", W / 2, y, vivid(t.accent), "center");
}

// ---------- templates ----------
const TEMPLATES = {
  async faqPremium(ctx, W, H, spec, acc) {
    const t = acc.theme;
    sectionTitle(ctx, "FAQ", W, t, 36);
    let y = 76;
    (spec.items || []).slice(0, 3).forEach(it => {
      const q = fitText(ctx, it.q || "", { x: W / 2, y, maxW: W - 180, maxLines: 2, size: 38, min: 22, align: "center", gradient: ["#FFFFFF", lighten(vivid(t.primary), 0.2)] });
      y += q.height + 6;
      const a = fitText(ctx, it.a || "", { x: W / 2, y, maxW: W - 240, maxLines: 2, size: 22, min: 15, weight: 400, family: BODY, align: "center", color: "rgba(255,255,255,0.78)" });
      y += a.height + 30;
    });
    footer(ctx, W, H, acc);
  },
  async proof(ctx, W, H, spec, acc) {
    const t = acc.theme;
    fitText(ctx, spec.question || "Samples", { x: W / 2, y: 40, maxW: W - 200, maxLines: 1, size: 44, min: 26, align: "center", gradient: ["#FFFFFF", lighten(vivid(t.primary), 0.2)] });
    fitText(ctx, spec.answer || "", { x: W / 2, y: 98, maxW: W - 240, maxLines: 1, size: 22, min: 15, weight: 400, family: BODY, align: "center", color: "rgba(255,255,255,0.78)" });
    footer(ctx, W, H, acc);
  },
  async banner(ctx, W, H, spec, acc, r, v, logo) {
    const t = acc.theme;
    const centered = v % 2 === 1;
    const pad = 64;
    if (centered) {
      const tags = (spec.tags || []).slice(0, 4);
      const head = { x: W / 2, maxW: W - 220, maxLines: 2, size: 58, min: 30, align: "center" };
      const sub = { x: W / 2, maxW: W - 280, maxLines: 1, size: 22, min: 15, weight: 400, family: BODY, align: "center" };
      const hM = fitText(ctx, spec.headline || acc.name, { ...head, y: 0, measure: true });
      const sM = spec.subline ? fitText(ctx, spec.subline, { ...sub, y: 0, measure: true }) : { height: 0 };
      const ls = 78, total = ls + 14 + 22 + 10 + hM.height + (sM.height ? 10 + sM.height : 0) + (tags.length ? 18 + 38 : 0);
      let y = Math.max(22, (H - total) / 2);
      drawLogo(ctx, logo, acc, W / 2 - ls / 2, y, ls); y += ls + 14;
      label(ctx, acc.name, W / 2, y, vivid(t.accent), "center"); y += 22 + 10;
      fitText(ctx, spec.headline || acc.name, { ...head, y, gradient: ["#FFFFFF", lighten(vivid(t.primary), 0.25)] }); y += hM.height;
      if (sM.height) { y += 10; fitText(ctx, spec.subline, { ...sub, y, color: "rgba(255,255,255,0.78)" }); y += sM.height; }
      if (tags.length) {
        y += 18;
        ctx.font = `600 17px ${BODY}`;
        const widths = tags.map(x => ctx.measureText(x).width + 34);
        let x = W / 2 - (widths.reduce((p, q) => p + q, 0) + (tags.length - 1) * 12) / 2;
        tags.forEach((tg, i) => { pill(ctx, tg, x, y, t, i === 0); x += widths[i] + 12; });
      }
    } else {
      drawLogo(ctx, logo, acc, W - pad - 190, H / 2 - 95, 190);
      label(ctx, acc.name, pad, 62, vivid(t.accent));
      const h = fitText(ctx, spec.headline || acc.name, { x: pad, y: 96, maxW: W - pad * 2 - 260, maxLines: 2, size: 66, min: 34, gradient: ["#FFFFFF", lighten(vivid(t.primary), 0.2)] });
      const s = fitText(ctx, spec.subline || "", { x: pad, y: 112 + h.height, maxW: W - pad * 2 - 280, maxLines: 2, size: 25, min: 16, weight: 400, family: BODY, color: "rgba(255,255,255,0.8)" });
      let x = pad; const ty = Math.min(H - 74, 140 + h.height + s.height);
      (spec.tags || []).slice(0, 4).forEach((tg, i) => { x += pill(ctx, tg, x, ty, t, i === 0) + 12; });
    }
  },
  async services(ctx, W, H, spec, acc, r, v) {
    const t = acc.theme;
    sectionTitle(ctx, spec.title || "Our services", W, t, 44);
    fitText(ctx, spec.heading || acc.name, { x: W / 2, y: 76, maxW: W - 200, maxLines: 1, size: 42, min: 28, align: "center", gradient: ["#FFFFFF", lighten(vivid(t.secondary), 0.2)] });
    const items = (spec.items || []).slice(0, 4);
    const n = Math.max(1, items.length), gap = 22, pad = 56;
    const cw = (W - pad * 2 - gap * (n - 1)) / n, ch = H - 220;
    const icons = ["◆", "⚡", "★", "▲"];
    items.forEach((it, i) => {
      const x = pad + i * (cw + gap), y = 160;
      glassCard(ctx, x, y, cw, ch, t, false);
      const c = [t.primary, t.secondary, t.accent, t.primary][i % 4];
      ctx.beginPath(); ctx.arc(x + 46, y + 52, 24, 0, Math.PI * 2); ctx.fillStyle = rgba(vivid(c), 0.22); ctx.fill();
      ctx.fillStyle = vivid(c); ctx.font = `800 22px ${HEAD}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(icons[i % 4], x + 46, y + 53);
      const h = fitText(ctx, it.title || "", { x: x + 24, y: y + 96, maxW: cw - 48, maxLines: 2, size: 26, min: 18, weight: 700 });
      fitText(ctx, it.text || "", { x: x + 24, y: y + 108 + h.height, maxW: cw - 48, maxLines: 6, size: 19, min: 14, weight: 400, family: BODY, lh: 1.4, color: "rgba(255,255,255,0.75)" });
    });
    footer(ctx, W, H, acc);
  },
  async features(ctx, W, H, spec, acc, r, v) {
    const t = acc.theme;
    sectionTitle(ctx, spec.title || "What you get", W, t, 44);
    fitText(ctx, spec.heading || "Everything included", { x: W / 2, y: 76, maxW: W - 200, maxLines: 1, size: 42, min: 28, align: "center", gradient: ["#FFFFFF", lighten(vivid(t.primary), 0.2)] });
    const items = (spec.items || []).slice(0, 8);
    const cols = items.length > 4 ? 2 : 1, rows = Math.ceil(items.length / cols);
    const pad = cols === 1 ? 220 : 70, gap = 18;
    const cw = (W - pad * 2 - (cols - 1) * 24) / cols, rh = Math.min(78, (H - 210 - (rows - 1) * gap) / rows);
    items.forEach((it, i) => {
      const col = cols === 2 ? i % 2 : 0, row = cols === 2 ? Math.floor(i / 2) : i;
      const x = pad + col * (cw + 24), y = 160 + row * (rh + gap);
      glassCard(ctx, x, y, cw, rh, t, false);
      ctx.beginPath(); ctx.arc(x + 34, y + rh / 2, 15, 0, Math.PI * 2); ctx.fillStyle = vivid(t.accent); ctx.fill();
      ctx.strokeStyle = luminance(t.accent) > 0.6 ? "#111" : "#fff"; ctx.lineWidth = 3.2; ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.beginPath(); ctx.moveTo(x + 27, y + rh / 2); ctx.lineTo(x + 32, y + rh / 2 + 5); ctx.lineTo(x + 42, y + rh / 2 - 5); ctx.stroke();
      fitText(ctx, it, { x: x + 62, y: y + rh / 2 - 13, maxW: cw - 84, maxLines: 1, size: 22, min: 14, weight: 600, family: BODY });
    });
    footer(ctx, W, H, acc);
  },
  async packages(ctx, W, H, spec, acc, r, v) {
    const t = acc.theme;
    sectionTitle(ctx, spec.title || "Packages", W, t, 40);
    const tiers = (spec.tiers || []).slice(0, 4);
    const n = Math.max(1, tiers.length), gap = 24, pad = n === 1 ? 380 : n === 2 ? 200 : 56;
    const cw = (W - pad * 2 - gap * (n - 1)) / n, top = 92, ch = H - top - 60;
    let featured = tiers.findIndex(x => /pro|premium|popular|best|recommended/i.test(x.name || ""));
    if (featured < 0) featured = n >= 3 ? 1 : n - 1;
    tiers.forEach((tr, i) => {
      const x = pad + i * (cw + gap), y = top + (i === featured ? 0 : 14), h = ch - (i === featured ? 0 : 14);
      glassCard(ctx, x, y, cw, h, t, i === featured);
      if (i === featured && n > 1) { pill(ctx, "★ Popular", x + cw / 2 - 64, y - 19, t, true); }
      fitText(ctx, tr.name || "", { x: x + cw / 2, y: y + 34, maxW: cw - 40, maxLines: 1, size: 24, min: 16, weight: 700, align: "center", color: vivid(i === featured ? t.primary : t.secondary) });
      fitText(ctx, tr.price || "", { x: x + cw / 2, y: y + 72, maxW: cw - 30, maxLines: 2, size: 46, min: 20, weight: 800, align: "center", color: "#fff" });
      ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fillRect(x + 28, y + 150, cw - 56, 1);
      let iy = y + 168;
      (tr.items || []).slice(0, 6).forEach(it => {
        ctx.fillStyle = vivid(t.accent); ctx.font = `800 18px ${BODY}`; ctx.textAlign = "left"; ctx.textBaseline = "top"; ctx.fillText("✓", x + 28, iy);
        const h2 = fitText(ctx, it, { x: x + 54, y: iy, maxW: cw - 82, maxLines: 2, size: 17, min: 13, weight: 400, family: BODY, lh: 1.3, color: "rgba(255,255,255,0.85)" });
        iy += h2.height + 10;
      });
    });
  },
  async process(ctx, W, H, spec, acc, r, v) {
    const t = acc.theme;
    sectionTitle(ctx, spec.title || "How it works", W, t, 44);
    const steps = (spec.steps || []).slice(0, 4);
    const n = Math.max(1, steps.length), pad = 70;
    const cw = (W - pad * 2) / n, cy = 160;
    ctx.strokeStyle = rgba(vivid(t.primary), 0.5); ctx.lineWidth = 3; ctx.setLineDash([8, 10]);
    ctx.beginPath(); ctx.moveTo(pad + cw / 2, cy); ctx.lineTo(W - pad - cw / 2, cy); ctx.stroke(); ctx.setLineDash([]);
    steps.forEach((st, i) => {
      const cx = pad + i * cw + cw / 2;
      ctx.save(); ctx.shadowColor = rgba(vivid(t.primary), 0.6); ctx.shadowBlur = 24;
      const g = ctx.createLinearGradient(cx - 40, cy - 40, cx + 40, cy + 40); g.addColorStop(0, vivid(t.primary)); g.addColorStop(1, vivid(t.secondary));
      ctx.beginPath(); ctx.arc(cx, cy, 40, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill(); ctx.restore();
      ctx.fillStyle = luminance(t.primary) > 0.6 ? "#111" : "#fff"; ctx.font = `800 32px ${HEAD}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(i + 1), cx, cy + 2);
      const h = fitText(ctx, st.title || "", { x: cx, y: cy + 66, maxW: cw - 40, maxLines: 2, size: 24, min: 16, weight: 700, align: "center" });
      fitText(ctx, st.text || "", { x: cx, y: cy + 76 + h.height, maxW: cw - 50, maxLines: 4, size: 17, min: 13, weight: 400, family: BODY, lh: 1.4, align: "center", color: "rgba(255,255,255,0.72)" });
    });
    footer(ctx, W, H, acc);
  },
  async cta(ctx, W, H, spec, acc, r, v, logo) {
    const t = acc.theme;
    drawLogo(ctx, logo, acc, 60, H / 2 - 60, 120);
    const h = fitText(ctx, spec.headline || "Ready to start?", { x: 220, y: 62, maxW: W - 640, maxLines: 2, size: 46, min: 26, gradient: ["#FFFFFF", lighten(vivid(t.primary), 0.2)] });
    fitText(ctx, spec.subline || acc.contact || "", { x: 220, y: 74 + h.height, maxW: W - 640, maxLines: 2, size: 21, min: 14, weight: 400, family: BODY, color: "rgba(255,255,255,0.78)" });
    ctx.font = `800 26px ${HEAD}`;
    const btn = spec.button || "Order now";
    const bw = Math.min(380, ctx.measureText(btn).width + 90), bh = 74, bx = W - bw - 60, by = H / 2 - bh / 2;
    ctx.save(); ctx.shadowColor = rgba(vivid(t.primary), 0.7); ctx.shadowBlur = 34;
    roundRect(ctx, bx, by, bw, bh, bh / 2);
    const g = ctx.createLinearGradient(bx, 0, bx + bw, 0); g.addColorStop(0, vivid(t.primary)); g.addColorStop(1, vivid(t.secondary));
    ctx.fillStyle = g; ctx.fill(); ctx.restore();
    fitText(ctx, btn + "  ➜", { x: bx + bw / 2, y: by + 22, maxW: bw - 40, maxLines: 1, size: 26, min: 16, align: "center", color: luminance(t.primary) > 0.6 ? "#111" : "#fff" });
  }
};

// Height adapts to the content so cards never have big empty areas
function heightFor(kind, spec) {
  const base = GRAPHIC_KINDS[kind].h;
  if (kind === "services") { const longest = Math.max(0, ...(spec.items || []).map(i => String(i.text || "").length)); return longest > 70 ? 520 : 470; }
  if (kind === "features") { const n = (spec.items || []).slice(0, 8).length; const rows = n > 4 ? Math.ceil(n / 2) : n; return Math.max(360, 160 + rows * 96 + 50); }
  if (kind === "packages") { const most = Math.max(1, ...(spec.tiers || []).map(t => (t.items || []).slice(0, 6).length)); return Math.max(400, 92 + 168 + most * 40 + 60); }
  if (kind === "process") return 420;
  return base;
}

// spec: { kind, ...text } ; returns PNG data URL
// opts.style: "poster" | "premium" (default: the account's style); opts.samples: screenshot data URLs for "proof"
export async function renderGraphic(spec, acc, variant = 0, opts = {}) {
  const kind = GRAPHIC_KINDS[spec.kind] ? spec.kind : "banner";
  const style = opts.style || acc.style?.graphics || "premium";
  await ensureFonts();
  const W = GRAPHIC_KINDS[kind].w;
  const H = style === "poster" ? posterHeight(kind, spec) : heightFor(kind, spec);
  const canvas = document.createElement("canvas");
  const scale = 1.5; // crisp on high-DPI screens; final PNG 1800px wide
  canvas.width = W * scale; canvas.height = H * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  const logo = await loadImage(acc.logo);
  if (style === "poster") {
    const mascots = acc.mascots || [];
    const mascot = mascots.length ? await loadImage(mascots[Math.abs(variant) % mascots.length]) : null;
    const samples = (await Promise.all((opts.samples || spec.samples || []).slice(0, 3).map(loadImage))).filter(Boolean);
    renderPoster(ctx, W, H, kind, spec, acc, variant, { logo, mascot, samples }, opts.look || "brand");
  } else {
    // premium style: the design's look shifts which brand colours lead
    const th = acc.theme || {};
    if (opts.look === "swap" || opts.look === "ink") acc = { ...acc, theme: opts.look === "swap" ? { ...th, primary: th.secondary, secondary: th.primary } : { ...th, primary: th.accent || th.primary, accent: th.primary } };
    const r = rng(variant + 7);
    background(ctx, W, H, acc.theme, r, variant);
    const k = TEMPLATES[kind] ? kind : (kind === "faq" ? "faqPremium" : "banner");
    await (TEMPLATES[k] || TEMPLATES.banner)(ctx, W, H, spec, acc, r, variant, logo);
  }
  return canvas.toDataURL("image/png");
}

// Fallback text for a graphic when the AI didn't provide one (uses only account data)
export function defaultSpec(kind, acc, services = []) {
  const svc = services[0] || acc.services?.[0] || {};
  switch (kind) {
    case "banner": return { kind, headline: svc.name || acc.name, subline: svc.offering || "", tags: [svc.pricing, svc.tat].filter(Boolean).slice(0, 3) };
    case "services": return { kind, title: "Our services", items: (services.length ? services : acc.services || []).slice(0, 4).map(s => ({ title: s.name, text: s.offering })) };
    case "features": return { kind, title: "What you get", items: String(svc.features || svc.offering || "").split(/\n|\+|,/).map(x => x.trim()).filter(Boolean).slice(0, 8) };
    case "packages": return { kind, title: "Pricing", tiers: (services.length ? services : acc.services || []).filter(s => s.pricing).slice(0, 4).map(s => ({ name: s.name, price: s.pricing, items: [s.offering, s.tat && `Delivery: ${s.tat}`].filter(Boolean) })) };
    case "process": return { kind, title: "How it works", steps: [{ title: "Choose", text: "Pick the service or package you need" }, { title: "Contact", text: acc.contact ? `Message us: ${acc.contact}` : "Send us a message" }, { title: "Delivery", text: svc.tat ? `Delivery time: ${svc.tat}` : "We confirm details and start" }] };
    case "cta": return { kind, headline: "Ready to get started?", subline: acc.contact || "", button: "Order now" };
    case "faq": return { kind, items: [{ q: "How long does it take?", a: svc.tat ? `Delivery time: ${svc.tat}` : "Message us for the timeline" }, { q: "Bulk orders?", a: svc.discount || "Message us for bulk pricing" }] };
    case "proof": return { kind, question: "Can I see samples?", answer: "Sure, here are a few" };
    default: return { kind };
  }
}
