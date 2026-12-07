// "Poster" graphic style: bold, premium marketplace posters in the account's own colors.
// Textured brand-color background, heavy slanted outlined headlines, white speech-bubble cards,
// torn-paper labels and the account's own mascot images (uploaded in Branding).
import { hexToRgb, lerpHex, luminance } from "./core.js";

const DISPLAY = "'Anton', 'Bebas Neue', Impact, 'Arial Narrow', sans-serif";
const BOLD = "'Poppins', 'Segoe UI', Arial, sans-serif";

const rgba = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };
const darken = (h, t) => lerpHex(h, "#000000", t);
const lighten = (h, t) => lerpHex(h, "#FFFFFF", t);
function rng(seed) { let s = (Math.abs(seed) * 9301 + 49297) % 233280 || 7; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }

// pick a background that is strong but lets white/yellow text read well
// look: "brand" (default) | "dark" | "swap" (other brand colour as background) | "ink" (charcoal with brand highlights)
export function posterPalette(theme, look = "brand") {
  if (look === "dark" || look === "ink" || look === "swap") {
    const brand = [theme.primary, theme.secondary, theme.accent].filter(Boolean);
    const brightest = brand.slice().sort((a, b) => luminance(b) - luminance(a))[0] || "#FFD23F";
    if (look === "swap") {
      const base = posterPalette(theme, "brand");
      const alt = brand.find(c => c !== base.bg && luminance(c) >= 0.15 && luminance(c) <= 0.75) || (() => { const sec = theme.secondary || ""; return sec && luminance(sec) > 0.1 && luminance(sec) < 0.9 ? darken(sec, 0.45) : darken(base.bg, 0.45); })();
      if (alt) {
        let hl = brand.filter(c => c !== alt).sort((a, b) => luminance(b) - luminance(a))[0];
        if (!hl || Math.abs(luminance(hl) - luminance(alt)) < 0.25 || luminance(hl) < 0.55) hl = "#FFFFFF";
        return { bg: alt, hl, ink: darken(alt, 0.72), second: base.bg, paper: "#FFFDF7" };
      }
    }
    const bg = look === "ink" ? "#16181E" : darken(theme.primary || "#333333", 0.72);
    let hl = brightest;
    let guard = 0; while (luminance(hl) < 0.55 && guard++ < 6) hl = lighten(hl, 0.25);
    if (Math.abs(luminance(hl) - luminance(bg)) < 0.35) hl = "#FFD23F";
    const second = brand.find(c => c !== brightest && luminance(c) > 0.3) || lighten(bg, 0.35);
    return { bg, hl, ink: "#0B0C10", second, paper: look === "ink" ? "#F7F7F2" : "#FFFDF7" };
  }
  const cands = [theme.primary, theme.secondary, theme.accent].map(c => ({ c, l: luminance(c) }));
  let bg = cands.find(x => x.l >= 0.22 && x.l <= 0.62)?.c || darken(theme.primary, 0.25);
  if (luminance(bg) > 0.62) bg = darken(bg, 0.3);
  const others = [theme.primary, theme.secondary, theme.accent].filter(c => c !== bg);
  // headline color: brightest other brand color if it reads on bg, else warm yellow
  let hl = others.sort((a, b) => luminance(b) - luminance(a))[0];
  if (!hl || Math.abs(luminance(hl) - luminance(bg)) < 0.25 || luminance(hl) < 0.55) hl = "#FFD23F";
  const ink = darken(bg, 0.72);               // outlines, dark text
  const second = others.find(c => c !== hl && Math.abs(luminance(c) - luminance(bg)) > 0.15) || lighten(bg, 0.35);
  return { bg, hl, ink, second, paper: "#FFFDF7" };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function wrap(ctx, text, maxW) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = []; let line = "";
  for (const w of words) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t; }
  if (line) lines.push(line);
  return lines;
}

// ---------- texture background ----------
function posterBackground(ctx, W, H, P, r) {
  ctx.fillStyle = P.bg; ctx.fillRect(0, 0, W, H);
  // soft light from top-centre + darker edges
  const g = ctx.createRadialGradient(W * 0.5, H * 0.2, 10, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
  g.addColorStop(0, rgba(lighten(P.bg, 0.25), 0.55)); g.addColorStop(1, rgba(darken(P.bg, 0.35), 0.65));
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // grunge speckles (printed-poster texture)
  for (let i = 0; i < W * H / 260; i++) {
    const x = r() * W, y = r() * H, s = r() * 2.2 + 0.4;
    ctx.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.08)";
    ctx.fillRect(x, y, s, s);
  }
  // scratchy streaks
  ctx.strokeStyle = "rgba(0,0,0,0.05)"; ctx.lineWidth = 1;
  for (let i = 0; i < 40; i++) { const y = r() * H, x = r() * W; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 60 + r() * 220, y + (r() - 0.5) * 6); ctx.stroke(); }
  // halftone corners
  halftone(ctx, 0, 0, W * 0.28, H * 0.5, rgba(darken(P.bg, 0.4), 0.35), 1);
  halftone(ctx, W * 0.72, H * 0.5, W * 0.28, H * 0.5, rgba(darken(P.bg, 0.4), 0.35), -1);
}
function halftone(ctx, x, y, w, h, color, dir) {
  ctx.fillStyle = color;
  const step = 14;
  for (let i = 0; i <= w; i += step) for (let j = 0; j <= h; j += step) {
    const fx = dir > 0 ? 1 - i / w : i / w, fy = dir > 0 ? 1 - j / h : j / h;
    const rad = Math.max(0, (fx * fy) * 5.2);
    if (rad < 0.4) continue;
    ctx.beginPath(); ctx.arc(x + i, y + j, rad, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------- display headline: heavy, slanted, outlined, shadowed ----------
function headline(ctx, text, { x, y, maxW, size = 96, min = 40, maxLines = 2, color, P, align = "center", lh = 1.0, measure = false }) {
  let s = size, lines = [];
  const T = String(text || "").toUpperCase();
  for (; s >= min; s -= 3) { ctx.font = `400 ${s}px ${DISPLAY}`; lines = wrap(ctx, T, maxW); if (lines.length <= maxLines) break; }
  lines = lines.slice(0, maxLines);
  const height = lines.length * s * lh;
  if (measure) return { height, size: s };
  ctx.save();
  ctx.font = `400 ${s}px ${DISPLAY}`; ctx.textAlign = align; ctx.textBaseline = "top"; ctx.lineJoin = "round";
  lines.forEach((l, i) => {
    const ly = y + i * s * lh;
    ctx.save();
    ctx.translate(x, ly); ctx.transform(1, 0, -0.14, 1, 0, 0); // slant
    // hard drop shadow
    ctx.fillStyle = rgba(P.ink, 0.85); ctx.fillText(l, 6, 7);
    ctx.lineWidth = Math.max(6, s * 0.09); ctx.strokeStyle = P.ink; ctx.strokeText(l, 0, 0);
    ctx.fillStyle = color || P.hl; ctx.fillText(l, 0, 0);
    ctx.restore();
  });
  ctx.restore();
  return { height, size: s };
}

// ---------- white speech-bubble card with halftone shadow ----------
function bubble(ctx, x, y, w, h, P, tail) {
  ctx.save();
  // halftone shadow
  ctx.save(); roundRect(ctx, x + 14, y + 16, w, h, 26); ctx.clip();
  ctx.fillStyle = rgba(P.ink, 0.55);
  for (let i = x + 14; i < x + 14 + w; i += 9) for (let j = y + 16; j < y + 16 + h; j += 9) { ctx.beginPath(); ctx.arc(i, j, 2.4, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
  // card + tail
  ctx.fillStyle = P.paper; ctx.strokeStyle = P.ink; ctx.lineWidth = 5;
  roundRect(ctx, x, y, w, h, 26); ctx.fill(); ctx.stroke();
  if (tail) {
    // wedge from the card edge towards the mascot; the inner part is painted over the border so it looks attached
    ctx.beginPath(); ctx.moveTo(tail.x1, tail.y1); ctx.lineTo(tail.tx, tail.ty); ctx.lineTo(tail.x2, tail.y2);
    ctx.fill(); ctx.stroke();
    const inset = tail.tx > tail.x1 ? -7 : 7;
    ctx.beginPath(); ctx.moveTo(tail.x1 + inset, tail.y1 + 4); ctx.lineTo(tail.tx + (inset > 0 ? 10 : -10), tail.ty); ctx.lineTo(tail.x2 + inset, tail.y2 - 4); ctx.closePath(); ctx.fill();
  }
  // paper grain
  ctx.save(); roundRect(ctx, x + 3, y + 3, w - 6, h - 6, 24); ctx.clip();
  for (let i = 0; i < w * h / 900; i++) { ctx.fillStyle = "rgba(0,0,0,0.035)"; ctx.fillRect(x + Math.random() * w, y + Math.random() * h, 2, 2); }
  ctx.restore();
  ctx.restore();
}

// ---------- torn paper label ----------
function tornTag(ctx, text, cx, cy, P, r, { size = 34, rot = 0, color } = {}) {
  ctx.save();
  ctx.font = `400 ${size}px ${DISPLAY}`;
  const w = ctx.measureText(String(text).toUpperCase()).width + 40, h = size + 22;
  ctx.translate(cx, cy); ctx.rotate(rot);
  ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
  ctx.beginPath();
  const jag = (len, n) => Array.from({ length: n + 1 }, (_, i) => [i * len / n, (r() - 0.5) * 6]);
  jag(w, 14).forEach(([dx, dy], i) => i ? ctx.lineTo(-w / 2 + dx, -h / 2 + dy) : ctx.moveTo(-w / 2 + dx, -h / 2 + dy));
  jag(h, 5).forEach(([dy, dx]) => ctx.lineTo(w / 2 + dx, -h / 2 + dy));
  jag(w, 14).reverse().forEach(([dx, dy]) => ctx.lineTo(-w / 2 + dx, h / 2 + dy));
  jag(h, 5).reverse().forEach(([dy, dx]) => ctx.lineTo(-w / 2 + dx, -h / 2 + dy));
  ctx.closePath(); ctx.fillStyle = P.paper; ctx.fill();
  ctx.shadowColor = "transparent";
  // tape
  ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.fillRect(-18, -h / 2 - 10, 36, 16);
  ctx.fillStyle = color || darken(P.bg, 0.15); ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.save(); ctx.transform(1, 0, -0.12, 1, 0, 0); ctx.fillText(String(text).toUpperCase(), 0, 2); ctx.restore();
  ctx.restore();
  return w;
}

// ---------- mascot / logo ----------
function drawMascot(ctx, img, logo, acc, P, { x, y, h, align = "left" }) {
  if (img) {
    const w = h * img.width / img.height;
    const dx = align === "right" ? x - w : x;
    ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.35)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 8;
    ctx.drawImage(img, dx, y, w, h); ctx.restore();
    return w;
  }
  // no mascot uploaded: large logo badge with thick outline
  const s = Math.min(h, 260), cx = align === "right" ? x - s / 2 : x + s / 2, cy = y + h - s / 2 - 10;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx + 8, cy + 10, s / 2 + 8, 0, Math.PI * 2); ctx.fillStyle = rgba(P.ink, 0.6); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, s / 2 + 8, 0, Math.PI * 2); ctx.fillStyle = P.paper; ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = P.ink; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, s / 2 - 2, 0, Math.PI * 2); ctx.clip();
  if (logo) ctx.drawImage(logo, cx - s / 2, cy - s / 2, s, s);
  else { ctx.fillStyle = P.bg; ctx.fill(); ctx.fillStyle = "#fff"; ctx.font = `400 ${s * 0.5}px ${DISPLAY}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText((acc.name || "?")[0], cx, cy); }
  ctx.restore();
  return s + 16;
}

function bullets(ctx, items, { x, y, maxW, maxH, P, center = false }) {
  let size = 30, lines;
  const layout = () => {
    const out = [];
    ctx.font = `700 ${size}px ${BOLD}`;
    items.forEach(it => wrap(ctx, "• " + it, maxW).forEach((l, k) => out.push(k ? "   " + l : l)));
    return out;
  };
  for (; size >= 16; size -= 1) { lines = layout(); if (lines.length * size * 1.35 <= maxH) break; }
  ctx.font = `700 ${size}px ${BOLD}`; ctx.fillStyle = "#16130f"; ctx.textAlign = center ? "center" : "left"; ctx.textBaseline = "top";
  const total = lines.length * size * 1.35;
  const y0 = y + Math.max(0, (maxH - total) / 2);
  lines.forEach((l, i) => ctx.fillText(l, center ? x + maxW / 2 : x, y0 + i * size * 1.35));
}

function footer(ctx, W, H, acc, P) {
  const t = [acc.name, acc.contact].filter(Boolean).join("  •  ");
  if (!t) return;
  ctx.font = `700 18px ${BOLD}`; ctx.textAlign = "center"; ctx.textBaseline = "bottom";
  ctx.fillStyle = rgba(P.ink, 0.75); ctx.fillText(t, W / 2, H - 16);
}

// ---------- templates ----------
export const POSTER_TEMPLATES = {
  banner(ctx, W, H, spec, acc, P, r, v, imgs) {
    const right = v % 2 === 0;
    const mascotW = drawMascot(ctx, imgs.mascot, imgs.logo, acc, P, { x: right ? W - 30 : 30, y: 40, h: H - 40, align: right ? "right" : "left" });
    const area = { x: right ? 50 : mascotW + 70, w: W - mascotW - 120 };
    const cx = area.x + area.w / 2;
    tornTag(ctx, acc.name, cx, 52, P, r, { size: 26, rot: -0.03 });
    const h = headline(ctx, spec.headline || acc.name, { x: cx, y: 96, maxW: area.w, size: 104, min: 48, maxLines: 2, P });
    ctx.font = `700 28px ${BOLD}`; ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    const sub = wrap(ctx, spec.subline || "", area.w - 20).slice(0, 2);
    sub.forEach((l, i) => { ctx.fillStyle = rgba(P.ink, 0.5); ctx.fillText(l, cx + 2, 112 + h.height + i * 36 + 2); ctx.fillStyle = "#fff"; ctx.fillText(l, cx, 112 + h.height + i * 36); });
    const tags = (spec.tags || []).slice(0, 3);
    if (tags.length) {
      ctx.font = `400 28px ${DISPLAY}`;
      const ws = tags.map(t => ctx.measureText(String(t).toUpperCase()).width + 40);
      let x = cx - (ws.reduce((a, b) => a + b, 0) + (tags.length - 1) * 22) / 2;
      const ty = Math.min(H - 52, 150 + h.height + sub.length * 36);
      tags.forEach((t, i) => { tornTag(ctx, t, x + ws[i] / 2, ty, P, r, { size: 28, rot: (i % 2 ? 0.04 : -0.04) }); x += ws[i] + 22; });
    }
  },
  features(ctx, W, H, spec, acc, P, r, v, imgs) {
    const items = (spec.items || []).slice(0, 8);
    const right = v % 2 === 1;
    const mascotW = drawMascot(ctx, imgs.mascot, imgs.logo, acc, P, { x: right ? W - 20 : 20, y: H * 0.28, h: H * 0.72, align: right ? "right" : "left" });
    const bx = right ? 40 : Math.max(240, mascotW - 40), bw = W - bx - (right ? Math.max(240, mascotW - 40) : 40), by = 40, bh = H - 80;
    bubble(ctx, bx, by, bw, bh, P, right
      ? { x1: bx + bw, y1: by + bh * 0.52, x2: bx + bw, y2: by + bh * 0.72, tx: bx + bw + 70, ty: by + bh * 0.82 }
      : { x1: bx, y1: by + bh * 0.52, x2: bx, y2: by + bh * 0.72, tx: bx - 70, ty: by + bh * 0.82 });
    const hd = headline(ctx, spec.title || "What you get?", { x: bx + bw / 2, y: by + 22, maxW: bw - 60, size: 62, min: 36, maxLines: 1, P, color: P.bg });
    bullets(ctx, items, { x: bx + 40, y: by + 40 + hd.height, maxW: bw - 80, maxH: bh - 70 - hd.height, P, center: true });
  },
  services(ctx, W, H, spec, acc, P, r, v, imgs) {
    const items = (spec.items || []).slice(0, 4);
    const h = headline(ctx, spec.title || "Our services", { x: W / 2, y: 30, maxW: W - 120, size: 80, min: 40, maxLines: 1, P });
    const n = Math.max(1, items.length), gap = 26, pad = 50, top = 60 + h.height;
    const cw = (W - pad * 2 - gap * (n - 1)) / n, ch = H - top - 50;
    items.forEach((it, i) => {
      const x = pad + i * (cw + gap);
      bubble(ctx, x, top, cw, ch, P, null);
      tornTag(ctx, String(i + 1).padStart(2, "0"), x + 46, top + 4, P, r, { size: 26, rot: -0.08, color: P.bg });
      ctx.font = `400 34px ${DISPLAY}`; ctx.fillStyle = P.bg; ctx.textAlign = "left"; ctx.textBaseline = "top";
      let s = 34; const tl = () => { ctx.font = `400 ${s}px ${DISPLAY}`; return wrap(ctx, String(it.title || "").toUpperCase(), cw - 48); };
      let lines = tl(); while (lines.length > 2 && s > 22) { s -= 2; lines = tl(); }
      lines.slice(0, 2).forEach((l, k) => ctx.fillText(l, x + 24, top + 48 + k * s * 1.05));
      const ty = top + 56 + Math.min(2, lines.length) * s * 1.05;
      ctx.font = `600 19px ${BOLD}`; ctx.fillStyle = "#2a241c";
      wrap(ctx, it.text || "", cw - 48).slice(0, 6).forEach((l, k) => ctx.fillText(l, x + 24, ty + k * 27));
    });
    footer(ctx, W, H, acc, P);
  },
  packages(ctx, W, H, spec, acc, P, r, v) {
    const tiers = (spec.tiers || []).slice(0, 4);
    const h = headline(ctx, spec.title || "Pricing", { x: W / 2, y: 26, maxW: W - 120, size: 80, min: 40, maxLines: 1, P });
    const n = Math.max(1, tiers.length), gap = 30, pad = n === 1 ? 330 : n === 2 ? 170 : 50, top = 70 + h.height;
    const cw = (W - pad * 2 - gap * (n - 1)) / n, ch = H - top - 50;
    let feat = tiers.findIndex(x => /pro|premium|popular|best|recommended/i.test(x.name || ""));
    if (feat < 0) feat = n >= 3 ? 1 : n - 1;
    tiers.forEach((tr, i) => {
      const x = pad + i * (cw + gap), y = top + (i === feat ? -8 : 6);
      bubble(ctx, x, y, cw, ch + (i === feat ? 14 : 0), P, null);
      ctx.textAlign = "center"; ctx.textBaseline = "top";
      ctx.font = `400 30px ${DISPLAY}`; ctx.fillStyle = "#2a241c";
      wrap(ctx, String(tr.name || "").toUpperCase(), cw - 40).slice(0, 2).forEach((l, k) => ctx.fillText(l, x + cw / 2, y + 30 + k * 32));
      tornTag(ctx, tr.price || "", x + cw / 2, y + 118, P, r, { size: Math.min(44, Math.max(26, 360 / Math.max(4, String(tr.price || "").length))), rot: i % 2 ? 0.03 : -0.03, color: P.bg });
      let iy = y + 170;
      ctx.font = `600 19px ${BOLD}`; ctx.textAlign = "left"; ctx.fillStyle = "#2a241c";
      (tr.items || []).slice(0, 5).forEach(it => wrap(ctx, "✓ " + it, cw - 50).slice(0, 2).forEach(l => { ctx.fillText(l, x + 26, iy); iy += 27; }));
      if (i === feat && n > 1) tornTag(ctx, "★ Most popular", x + cw / 2, y - 6, P, r, { size: 22, rot: 0.02, color: P.bg });
    });
  },
  process(ctx, W, H, spec, acc, P, r) {
    const steps = (spec.steps || []).slice(0, 4);
    const h = headline(ctx, spec.title || "How it works", { x: W / 2, y: 30, maxW: W - 120, size: 80, min: 40, maxLines: 1, P });
    const n = Math.max(1, steps.length), pad = 50, gap = 26, top = 76 + h.height;
    const cw = (W - pad * 2 - gap * (n - 1)) / n, ch = H - top - 46;
    steps.forEach((st, i) => {
      const x = pad + i * (cw + gap);
      bubble(ctx, x, top, cw, ch, P, null);
      ctx.save(); ctx.translate(x + cw / 2, top); ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fillStyle = P.bg; ctx.fill(); ctx.lineWidth = 5; ctx.strokeStyle = P.ink; ctx.stroke();
      ctx.font = `400 40px ${DISPLAY}`; ctx.fillStyle = P.hl; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(i + 1), 0, 2); ctx.restore();
      ctx.font = `400 30px ${DISPLAY}`; ctx.fillStyle = P.bg; ctx.textAlign = "center"; ctx.textBaseline = "top";
      const tl = wrap(ctx, String(st.title || "").toUpperCase(), cw - 30).slice(0, 2);
      tl.forEach((l, k) => ctx.fillText(l, x + cw / 2, top + 50 + k * 32));
      ctx.font = `600 18px ${BOLD}`; ctx.fillStyle = "#2a241c";
      wrap(ctx, st.text || "", cw - 36).slice(0, 4).forEach((l, k) => ctx.fillText(l, x + cw / 2, top + 62 + tl.length * 32 + k * 25));
    });
  },
  faq(ctx, W, H, spec, acc, P, r, v, imgs) {
    const items = (spec.items || []).slice(0, 3);
    let y = 30;
    const mascotSide = v % 2 === 0 ? "right" : "left";
    if (imgs.mascot || imgs.logo) drawMascot(ctx, imgs.mascot, imgs.logo, acc, P, { x: mascotSide === "right" ? W - 20 : 20, y: 20, h: Math.min(220, H * 0.4), align: mascotSide });
    const maxW = W - 360;
    items.forEach(it => {
      const qh = headline(ctx, it.q, { x: W / 2, y, maxW, size: 66, min: 34, maxLines: 2, P });
      y += qh.height + 8;
      const ah = headline(ctx, it.a, { x: W / 2, y, maxW: W - 200, size: 40, min: 24, maxLines: 2, P, color: "#FFFFFF" });
      y += ah.height + 36;
    });
    footer(ctx, W, H, acc, P);
  },
  proof(ctx, W, H, spec, acc, P, r, v, imgs) {
    const q = headline(ctx, spec.question || "Can I see samples?", { x: W / 2, y: 26, maxW: W - 300, size: 84, min: 40, maxLines: 1, P });
    const a = headline(ctx, spec.answer || "Sure", { x: W / 2, y: 34 + q.height, maxW: W - 300, size: 58, min: 30, maxLines: 1, P, color: "#FFFFFF" });
    if (imgs.mascot || imgs.logo) drawMascot(ctx, imgs.mascot, imgs.logo, acc, P, { x: W - 20, y: 14, h: 190, align: "right" });
    const shots = (imgs.samples || []).slice(0, 3);
    const top = 60 + q.height + a.height, pad = 46, gap = 22, n = Math.max(1, shots.length);
    const cw = (W - pad * 2 - gap * (n - 1)) / n, ch = H - top - 46;
    shots.forEach((img, i) => {
      const x = pad + i * (cw + gap);
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,0.4)"; ctx.shadowBlur = 16; ctx.shadowOffsetY = 8;
      ctx.fillStyle = "#fff"; roundRect(ctx, x, top, cw, ch, 10); ctx.fill(); ctx.restore();
      ctx.save(); roundRect(ctx, x + 8, top + 8, cw - 16, ch - 16, 6); ctx.clip();
      const s = Math.max((cw - 16) / img.width, (ch - 16) / img.height);
      ctx.drawImage(img, x + 8 + (cw - 16 - img.width * s) / 2, top + 8, img.width * s, img.height * s);
      ctx.restore();
    });
    if (!shots.length) { ctx.font = `700 22px ${BOLD}`; ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.fillText("Upload sample screenshots in the Generator", W / 2, top + 60); }
  },
  cta(ctx, W, H, spec, acc, P, r, v, imgs) {
    drawMascot(ctx, imgs.mascot, imgs.logo, acc, P, { x: 26, y: 18, h: H - 18, align: "left" });
    const left = imgs.mascot ? 300 : 320;
    const h = headline(ctx, spec.headline || "Ready to start?", { x: left + (W - left - 380) / 2, y: 40, maxW: W - left - 400, size: 72, min: 36, maxLines: 2, P });
    ctx.font = `700 24px ${BOLD}`; ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    wrap(ctx, spec.subline || acc.contact || "", W - left - 420).slice(0, 2).forEach((l, i) => ctx.fillText(l, left + (W - left - 380) / 2, 56 + h.height + i * 30));
    // button
    const bw = 330, bh = 96, bx = W - bw - 40, by = H / 2 - bh / 2;
    ctx.save(); ctx.fillStyle = P.ink; roundRect(ctx, bx + 8, by + 10, bw, bh, 18); ctx.fill();
    ctx.fillStyle = P.hl; roundRect(ctx, bx, by, bw, bh, 18); ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = P.ink; ctx.stroke(); ctx.restore();
    ctx.font = `400 44px ${DISPLAY}`; ctx.fillStyle = P.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let s = 44; const label = String(spec.button || "Order now").toUpperCase() + " ➜";
    while (ctx.measureText(label).width > bw - 40 && s > 22) { s -= 2; ctx.font = `400 ${s}px ${DISPLAY}`; }
    ctx.fillText(label, bx + bw / 2, by + bh / 2 + 2);
  }
};

// Height estimated from the text so cards never have big empty areas
const linesFor = (text, charsPerLine) => Math.max(1, Math.ceil(String(text || "").length / Math.max(8, charsPerLine)));
export function posterHeight(kind, spec) {
  if (kind === "banner") return 520;
  if (kind === "features") {
    const items = (spec.items || []).slice(0, 8);
    const lines = items.reduce((n, it) => n + linesFor("• " + it, 44), 0) || 1;
    return Math.max(400, 150 + lines * 44 + 70);
  }
  if (kind === "services") {
    const items = (spec.items || []).slice(0, 4), n = Math.max(1, items.length);
    const cw = (1100 - 26 * (n - 1)) / n;
    const t = Math.max(1, ...items.map(i => Math.min(2, linesFor(i.title, (cw - 48) / 17))));
    const d = Math.max(1, ...items.map(i => Math.min(6, linesFor(i.text, (cw - 48) / 10.5))));
    return 150 + 60 + t * 36 + d * 27 + 50;
  }
  if (kind === "packages") { const most = Math.max(1, ...(spec.tiers || []).map(t => (t.items || []).slice(0, 5).reduce((n, it) => n + Math.min(2, linesFor("✓ " + it, 26)), 0))); return 150 + 200 + most * 27 + 60; }
  if (kind === "process") {
    const steps = (spec.steps || []).slice(0, 4), n = Math.max(1, steps.length);
    const cw = (1100 - 26 * (n - 1)) / n;
    const t = Math.max(1, ...steps.map(st => Math.min(2, linesFor(st.title, (cw - 30) / 16))));
    const d = Math.max(1, ...steps.map(st => Math.min(4, linesFor(st.text, (cw - 36) / 10))));
    return 150 + 60 + t * 32 + d * 25 + 60;
  }
  if (kind === "faq") return 70 + (spec.items || []).slice(0, 3).reduce((h, it) => h + Math.min(2, linesFor(it.q, 34)) * 66 + Math.min(2, linesFor(it.a, 62)) * 40 + 44, 0) + 30;
  if (kind === "proof") return 620;
  if (kind === "cta") return 330;
  return 520;
}

export function renderPoster(ctx, W, H, kind, spec, acc, variant, imgs, look = "brand") {
  const P = posterPalette(acc.theme, look);
  const r = rng(variant + 11);
  posterBackground(ctx, W, H, P, r);
  (POSTER_TEMPLATES[kind] || POSTER_TEMPLATES.banner)(ctx, W, H, spec, acc, P, r, variant, imgs);
}
