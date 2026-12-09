// Turn pasted XenForo BBCode into normal, editable sections (headings, text, images, tables, lists, spoilers, buttons…).
// Anything it can't map cleanly (complex tables, media embeds, code) becomes a Custom BBCode section, so nothing is lost.
import { createBlockData, normalizeBlock, gradientStopsFromBB, XF_FONTS } from "./core.js";

const OPEN_RE = /\[(CENTER|LEFT|RIGHT|INDENT|TABLE|SPOILER|QUOTE|LIST|CODE|IMG|HR|MEDIA|HEADING|ATTACH)((?:=|\s)[^\]]*)?\]/i;
const INLINE_TAGS = ["B", "I", "U", "S", "COLOR", "SIZE", "FONT", "URL", "EMAIL", "ISPOILER", "ICODE"];
const DIVIDER_CHARS = /^[\s━─═_▬•·~～〜░▒▓◆◇⋆☆✦★✧*\-=⋅—–|]+$/;
const CTA_WORDS = /\b(order|buy|purchase|contact|telegram|skype|whatsapp|discord|pm|message|dm|get started|join|book|hire|start now|sign up|claim)\b/i;

export function looksLikeBBCode(text) {
  return /\[(\/)?(B|I|U|URL|IMG|SIZE|COLOR|FONT|CENTER|LEFT|RIGHT|TABLE|TR|TD|SPOILER|LIST|QUOTE|HEADING|MEDIA)\b[^\]]*\]/i.test(String(text || ""));
}

// plain text of a BBCode fragment
export function stripBB(s) {
  return String(s || "").replace(/\[\*\]/g, "• ").replace(/\[\/?[a-z*]+(?:=[^\]]*|\s[^\]]*)?\]/gi, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function attrValue(attr) {
  const a = String(attr || "").trim();
  if (!a) return "";
  if (a.startsWith("=")) return a.slice(1).trim().replace(/^["']|["']$/g, "");
  return "";
}
function namedAttr(attr, name) {
  const m = String(attr || "").match(new RegExp(`${name}\\s*=\\s*["']?([^"'\\]\\s]+)`, "i"));
  return m ? m[1] : "";
}

// find the matching close tag, counting nested tags of the same name
function findClose(src, tag, from) {
  const re = new RegExp(`\\[(/?)${tag}(?:[=\\s][^\\]]*)?\\]`, "gi");
  re.lastIndex = from;
  let depth = 1, m;
  while ((m = re.exec(src))) {
    if (m[1]) { if (--depth === 0) return { start: m.index, end: re.lastIndex }; }
    else depth++;
  }
  return null;
}

// inline tags still open on this line (so we don't split a [SIZE] that spans lines)
function openDepth(s) {
  let d = 0;
  for (const t of INLINE_TAGS) {
    const opens = (s.match(new RegExp(`\\[${t}(?:=[^\\]]*)?\\]`, "gi")) || []).length;
    const closes = (s.match(new RegExp(`\\[/${t}\\]`, "gi")) || []).length;
    d += Math.max(0, opens - closes);
  }
  return d;
}

function maxSize(s) {
  let max = 0;
  for (const m of String(s).matchAll(/\[SIZE=["']?(\d+)(px)?["']?\]/gi)) {
    let n = Number(m[1]);
    if (m[2]) n = n >= 26 ? 7 : n >= 22 ? 6 : n >= 18 ? 5 : n >= 15 ? 4 : 3; // px sizes -> XenForo 1-7
    max = Math.max(max, n);
  }
  return max;
}
const firstHex = s => (String(s).match(/\[COLOR=["']?(#[0-9a-f]{3,8})["']?\]/i) || [])[1] || "";
const colorCount = s => (String(s).match(/\[COLOR=/gi) || []).length;

function dividerStyleOf(plain) {
  if (/░▒▓/.test(plain)) return "prism";
  if (/◆/.test(plain)) return "diamond";
  if (/[⋆☆]/.test(plain)) return "sparkle";
  if (/▬/.test(plain)) return "bar";
  if (/[～〜~]{4,}/.test(plain)) return "wave";
  if (/(•\s*){3,}/.test(plain)) return "dots";
  return "solid";
}

// unwrap FONT/SIZE/COLOR tags that wrap a whole paragraph into section settings
function unwrapParagraph(text) {
  const out = { text: text.trim(), font: "", size: "", color: "", bold: false, italic: false };
  for (let guard = 0; guard < 8; guard++) {
    const m = out.text.match(/^\[(FONT|SIZE|COLOR|B|I)(?:=["']?([^\]"']+)["']?)?\]([\s\S]*)\[\/\1\]$/i);
    if (!m) break;
    const tag = m[1].toUpperCase(), inner = m[3];
    if (new RegExp(`\\[/${tag}\\]`, "i").test(inner)) break; // the close tag isn't the outer one
    if (tag === "FONT") out.font = m[2] || "";
    if (tag === "SIZE") out.size = /^\d$/.test(m[2] || "") ? m[2] : "";
    if (tag === "COLOR") out.color = /^#[0-9a-f]{3,8}$/i.test(m[2] || "") ? m[2] : "";
    if (tag === "B") out.bold = true;
    if (tag === "I") out.italic = true;
    out.text = inner.trim();
  }
  return out;
}

function imageBlock(attr, inner, align, link) {
  const url = stripBB(inner).trim();
  if (!url) return null;
  const w = namedAttr(attr, "width");
  const width = !w ? "100%" : /%$/.test(w) ? w : (parseInt(w, 10) >= 820 ? "100%" : String(parseInt(w, 10) || "100%"));
  return createBlockData("image", { url, width, align: align === "LEFT" ? "LEFT" : align === "RIGHT" ? "RIGHT" : "CENTER", link: link || "" });
}

function tableBlocks(attr, inner, raw, align, ctx) {
  const rowTags = [];
  const rows = [...inner.matchAll(/\[TR\]([\s\S]*?)\[\/TR\]/gi)].map(r => { const cells = [...r[1].matchAll(/\[(TD|TH)(?:[^\]]*)\]([\s\S]*?)\[\/\1\]/gi)]; rowTags.push((cells[0]?.[1] || "TD").toLowerCase()); return cells.map(c => c[2]); });
  if (!rows.length) return [custom("Table", raw)];
  // a one-cell table is usually a "box": text-only -> highlight box, otherwise read what's inside
  if (rows.length === 1 && rows[0].length === 1) {
    const cell = rows[0][0];
    if (!OPEN_RE.test(cell)) {
      const lines = cell.trim().split("\n");
      const first = lines[0] || "";
      const isTitle = lines.length > 1 && (maxSize(first) >= 4 || /^\s*(\[[^\]]+\])*\[B\]/i.test(first)) && stripBB(first).length <= 60;
      return [createBlockData("highlight", { tone: "brand", variant: "box", title: isTitle ? stripBB(first) : "", text: (isTitle ? lines.slice(1).join("\n") : cell).trim() })];
    }
    return parse(cell, align, ctx);
  }
  const cols = rows[0].length;
  const regular = cols >= 2 && rows.length >= 2 && rows.every(r => r.length === cols);
  const editable = rows.every(r => r.every(c => !/\[(IMG|TABLE|SPOILER|MEDIA|ATTACH|QUOTE|CODE)\b/i.test(c)));
  if (regular && editable) {
    // keep each cell's own formatting (colours, bold, lists): it's edited as rich text and written back as-is
    const clean = c => c.replace(/^\s*\n|\n\s*$/g, "").trim();
    return [createBlockData("comparison", { title: "", style: "plain", headTag: rowTags[0] === "th" ? "th" : "td", tableAttr: (attr || "").replace(/^=/, " ").trimEnd(),
      headers: rows[0].map(clean), rows: rows.slice(1).map(r => r.map(clean)), highlightCol: -1 })];
  }
  return [custom("Table", raw)];
}

function custom(name, bbcode) { return createBlockData("custom", { name: `${name} (pasted)`, bbcode: bbcode.trim() }); }

// plain text between block tags: split into lines, then classify (heading, divider, button, text)
function textBlocks(text, align, ctx) {
  const out = [];
  const lines = String(text || "").split("\n");
  // merge lines so inline tags that span several lines stay together
  const units = [];
  let buf = "";
  for (const line of lines) {
    buf = buf ? buf + "\n" + line : line;
    if (openDepth(buf) === 0) { units.push(buf); buf = ""; }
  }
  if (buf) units.push(buf);

  let para = [];
  let kicker = "";
  const flush = () => {
    const raw = para.join("\n").trim();
    para = [];
    if (!raw || !stripBB(raw)) return;
    const p = unwrapParagraph(raw);
    out.push(createBlockData("paragraph", { text: p.text, font: p.font, size: p.size, color: p.color, bold: p.bold, italic: p.italic, align }));
  };

  for (const unit of units) {
    const plain = stripBB(unit);
    if (!plain) { flush(); continue; }
    const oneLine = !plain.includes("\n");
    // ✦ KICKER ✦ line right above a heading
    if (oneLine && /^[✦★◆•◇✧]\s*[^\n]{2,40}\s*[✦★◆•◇✧]$/.test(plain) && maxSize(unit) <= 3) { flush(); kicker = plain.replace(/^[✦★◆•◇✧]\s*|\s*[✦★◆•◇✧]$/g, ""); continue; }
    // divider line
    if (oneLine && plain.length >= 5 && DIVIDER_CHARS.test(plain) && !/[a-z0-9]/i.test(plain)) { flush(); kicker = ""; out.push(createBlockData("divider", { style: dividerStyleOf(plain) })); continue; }
    // button: a short link like "ORDER NOW" / "Contact on Telegram"
    const url = (unit.match(/\[URL=["']?([^\]"']+)["']?\]/i) || [])[1];
    const label = plain.replace(/[▛▜▀━➤➜→【】()\[\]]/g, "").replace(/\s+/g, " ").trim();
    if (oneLine && url && label.length >= 2 && label.length <= 40 && (label === label.toUpperCase() || CTA_WORDS.test(label)) && maxSize(unit) >= 4) {
      flush(); kicker = "";
      out.push(createBlockData("cta", { label, url, subtext: "" }));
      continue;
    }
    // heading: big, or a short bold line that isn't a sentence
    const size = maxSize(unit);
    const wholeBold = /^\s*(\[(?!\/)[^\]]+\]\s*)*\[B\]/i.test(unit) && /\[\/B\]\s*(\[\/[^\]]+\]\s*)*$/i.test(unit);
    if (oneLine && plain.length <= 90 && (size >= 5 || (wholeBold && plain.length <= 60 && !/[.,;]$/.test(plain) && (size >= 4 || plain.length <= 45)))) {
      flush();
      const gradient = colorCount(unit) >= 4;
      const font = (unit.match(/\[FONT=["']?([^\]"']+)["']?\]/i) || [])[1] || "";
      out.push(createBlockData("heading", { kicker, title: plain, subtitle: "", size: size >= 7 ? "7" : size === 6 ? "6" : size >= 4 ? String(Math.max(4, size)) : "5", align, gradient, color: gradient ? "" : (firstHex(unit) || "primary"), gradientColors: gradient ? gradientStopsFromBB(unit) : [],
        font: XF_FONTS.find(f => f.toLowerCase() === font.trim().toLowerCase()) || "",
        bold: wholeBold || /\[B\]/i.test(unit), italic: /\[I\]/i.test(unit) && stripBB(unit.replace(/\[I\][\s\S]*?\[\/I\]/gi, "")).trim() === "", underline: /\[U\][\s\S]*\[\/U\]/i.test(unit) && stripBB(unit.replace(/\[U\][\s\S]*?\[\/U\]/gi, "")).trim() === "" }));
      kicker = "";
      continue;
    }
    if (kicker) { para.push(kicker); kicker = ""; }
    para.push(unit);
  }
  if (kicker) para.push(kicker);
  flush();
  return out;
}

function parse(src, align = "LEFT", ctx = { depth: 0 }) {
  const out = [];
  if (ctx.depth > 12) return [custom("Section", src)];
  let rest = src;
  for (let guard = 0; guard < 400; guard++) {
    const m = rest.match(OPEN_RE);
    if (!m) { out.push(...textBlocks(rest, align, ctx)); break; }
    out.push(...textBlocks(rest.slice(0, m.index), align, ctx));
    const tag = m[1].toUpperCase(), attr = m[2] || "";
    const openEnd = m.index + m[0].length;
    const close = findClose(rest, tag, openEnd);
    if (tag === "HR") { out.push(createBlockData("divider", { style: "solid" })); rest = rest.slice(close ? close.end : openEnd); continue; }
    if (!close) { out.push(...textBlocks(rest.slice(m.index), align, ctx)); break; } // unbalanced tag: keep as text
    const inner = rest.slice(openEnd, close.start);
    const raw = rest.slice(m.index, close.end);
    const sub = { depth: ctx.depth + 1 };
    switch (tag) {
      case "CENTER": case "LEFT": case "RIGHT": out.push(...parse(inner, tag, sub)); break;
      case "INDENT": out.push(...parse(inner, align, sub)); break;
      case "IMG": { const b = imageBlock(attr, inner, align, namedAttr(attr, "link")); if (b) out.push(b); break; }
      case "SPOILER": {
        // a spoiler inside [CENTER]/[RIGHT] keeps that position; a body wrapped in one align tag keeps that too
        let body = inner.trim(), textAlign = "";
        const w = body.match(/^\[(LEFT|CENTER|RIGHT)\]([\s\S]*)\[\/\1\]$/i);
        if (w && !/\[\/?(LEFT|CENTER|RIGHT)\]/i.test(w[2])) { textAlign = w[1].toUpperCase(); body = w[2].trim(); }
        const pos = align === "CENTER" || align === "RIGHT" ? align : "LEFT";
        out.push(createBlockData("spoiler", { title: attrValue(attr) || "Details", align: pos, textAlign: textAlign === pos ? "" : textAlign, ...spoilerParts(body) }));
        break;
      }
      case "QUOTE": {
        if (OPEN_RE.test(inner.replace(/\[\/?(CENTER|LEFT|RIGHT)\]/gi, ""))) { out.push(custom("Quote", raw)); break; }
        const p = unwrapParagraph(inner.replace(/\[\/?(CENTER|LEFT|RIGHT)\]/gi, "").trim());
        out.push(createBlockData("quote", { text: p.text, author: attrValue(attr).split(",")[0] || "", align: /\[CENTER\]/i.test(inner) || align === "CENTER" ? "CENTER" : "LEFT" }));
        break;
      }
      case "LIST": {
        const items = inner.split(/\[\*\]/).map(x => x.trim()).filter(x => stripBB(x));
        if (!items.length) break;
        out.push(createBlockData("features", { title: "", items: items.map(x => stripBB(x).replace(/\n+/g, " ")), layout: /^=?\s*["']?1/.test(attr) ? "numbered" : "list" }));
        break;
      }
      case "TABLE": out.push(...tableBlocks(attr, inner, raw, align, sub)); break;
      case "HEADING": {
        const lvl = Number(attrValue(attr)) || 2;
        out.push(createBlockData("heading", { kicker: "", title: stripBB(inner), subtitle: "", size: lvl <= 1 ? "7" : lvl === 2 ? "6" : "5", align, gradient: false, color: "primary" }));
        break;
      }
      default: out.push(custom(tag === "MEDIA" ? "Video" : tag === "CODE" ? "Code" : tag === "ATTACH" ? "Attachment" : tag, raw));
    }
    rest = rest.slice(close.end);
  }
  return out;
}

// Main entry: BBCode text -> array of editable section objects
// A pasted spoiler: plain image lines at the end (or the start) become its image list, so they can be
// edited like gallery images; the rest stays as its text. Images inside sentences or links stay in the text.
const IMG_LINE = /^\s*(?:\[(CENTER|LEFT|RIGHT)\]\s*)?\[IMG(?:=[^\]]*)?(?:\s[^\]]*)?\]\s*(https?:\/\/[^\s\[\]]+)\s*\[\/IMG\]\s*(?:\[\/(?:CENTER|LEFT|RIGHT)\])?\s*$/i;
export function spoilerParts(inner) {
  const lines = String(inner || "").split(/\r?\n/);
  const isImg = l => IMG_LINE.test(l), blank = l => !l.trim();
  const take = (from, step) => {
    const urls = []; let i = from;
    while (i >= 0 && i < lines.length && (isImg(lines[i]) || blank(lines[i]))) { if (isImg(lines[i])) urls.push(lines[i].match(IMG_LINE)[2]); i += step; }
    return { urls: step < 0 ? urls.reverse() : urls, stop: i };
  };
  const item = url => ({ localData: "", url, attachId: "", useAttach: false, caption: "" });
  let end = take(lines.length - 1, -1);
  if (end.urls.length) return { content: lines.slice(0, end.stop + 1).join("\n").trim(), items: end.urls.map(item), imagePos: "below" };
  const start = take(0, 1);
  if (start.urls.length) return { content: lines.slice(start.stop).join("\n").trim(), items: start.urls.map(item), imagePos: "above" };
  return { content: String(inner || "").trim() };
}

export function bbcodeToBlocks(bb) {
  let src = String(bb || "").replace(/\r\n?/g, "\n").replace(/​/g, "");
  if (!src.trim()) return [];
  // [URL=x][IMG]…[/IMG][/URL] -> an image section that keeps its link
  src = src.replace(/\[URL=["']?([^\]"']+)["']?\]\s*\[IMG([^\]]*)\]([\s\S]*?)\[\/IMG\]\s*\[\/URL\]/gi, (_, link, attr, inner) => `[IMG link="${link}"${attr}]${inner}[/IMG]`);
  const blocks = parse(src, "LEFT").map(normalizeBlock).filter(Boolean);
  // drop empty text sections and merge back-to-back dividers
  return blocks.filter((b, i) => !(b.type === "divider" && blocks[i - 1]?.type === "divider"));
}
