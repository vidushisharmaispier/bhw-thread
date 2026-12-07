// BBCode <-> editable HTML for the visual text editor.
// Supports the inline formatting people use in thread text: B, I, U, S, COLOR, SIZE, FONT, URL and per-line CENTER/LEFT/RIGHT.
// Every line becomes its own <div>, so each line can be edited and styled on its own.

const INLINE = ["B", "I", "U", "S", "COLOR", "SIZE", "FONT", "URL"];
const ALIGN = ["CENTER", "LEFT", "RIGHT"];
const TOKEN = /\[(\/?)(B|I|U|S|COLOR|SIZE|FONT|URL|CENTER|LEFT|RIGHT)(=[^\]]*)?\]/gi;
// tags the visual editor can't show: text containing them opens in BBCode mode
const OTHER_TAGS = /\[\/?(IMG|TABLE|TR|TD|TH|SPOILER|ISPOILER|QUOTE|LIST|\*|CODE|ICODE|MEDIA|ATTACH|INDENT|HEADING|HR|USER|EMAIL|PLAIN|MEDIA)\b[^\]]*\]/i;

export function canEditVisually(bb) { return !OTHER_TAGS.test(String(bb || "")); }

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unq = s => String(s || "").trim().replace(/^["']|["']$/g, "");

// 1) make every line self-contained: tags open at a line break are closed and reopened on the next line
export function splitLines(bb) {
  const lines = [];
  let stack = [], cur = "";
  const open = t => `[${t.name}${t.arg || ""}]`;
  const src = String(bb || "").replace(/\r\n?/g, "\n");
  let i = 0;
  const re = new RegExp(TOKEN.source + "|\\n", "gi");
  let m;
  while ((m = re.exec(src))) {
    cur += src.slice(i, m.index);
    i = re.lastIndex;
    if (m[0] === "\n") {
      for (let k = stack.length - 1; k >= 0; k--) cur += `[/${stack[k].name}]`;
      lines.push(cur);
      cur = stack.map(open).join("");
      continue;
    }
    const name = m[2].toUpperCase();
    if (!m[1]) { stack.push({ name, arg: m[3] || "" }); cur += m[0]; continue; }
    const at = stack.map(t => t.name).lastIndexOf(name);
    if (at < 0) continue; // stray close tag: drop it
    const above = stack.slice(at + 1);
    for (let k = stack.length - 1; k > at; k--) cur += `[/${stack[k].name}]`;
    cur += `[/${name}]`;
    stack = stack.slice(0, at);
    for (const t of above) { cur += open(t); stack.push(t); }
  }
  cur += src.slice(i);
  for (let k = stack.length - 1; k >= 0; k--) cur += `[/${stack[k].name}]`;
  lines.push(cur);
  return lines;
}

// 2) one line of BBCode -> HTML
function lineToHtml(line) {
  let align = "";
  let html = "";
  let last = 0;
  const re = new RegExp(TOKEN.source, "gi");
  let m;
  while ((m = re.exec(line))) {
    html += esc(line.slice(last, m.index));
    last = re.lastIndex;
    const close = !!m[1], name = m[2].toUpperCase(), arg = unq((m[3] || "").slice(1));
    if (ALIGN.includes(name)) { if (!close) align = name.toLowerCase(); continue; }
    if (close) { html += { B: "</b>", I: "</i>", U: "</u>", S: "</s>", URL: "</a>" }[name] || "</font>"; continue; }
    if (name === "B") html += "<b>";
    else if (name === "I") html += "<i>";
    else if (name === "U") html += "<u>";
    else if (name === "S") html += "<s>";
    else if (name === "COLOR") html += `<font color="${esc(arg)}">`;
    else if (name === "SIZE") html += `<font size="${esc(/^\d$/.test(arg) ? arg : pxToXf(arg))}">`;
    else if (name === "FONT") html += `<font face="${esc(arg)}">`;
    else if (name === "URL") html += `<a href="${esc(arg)}">`;
  }
  html += esc(line.slice(last));
  const style = align && align !== "left" ? ` style="text-align:${align}"` : "";
  return `<div${style}>${html || "<br>"}</div>`;
}

export function bbToHtml(bb) { return splitLines(bb).map(lineToHtml).join(""); }

const XF_PX = { 1: 9, 2: 10, 3: 12, 4: 15, 5: 18, 6: 22, 7: 26 };
function pxToXf(v) {
  const px = parseFloat(v);
  if (!Number.isFinite(px)) return "4";
  let best = 4, diff = 1e9;
  for (const [k, p] of Object.entries(XF_PX)) if (Math.abs(p - px) < diff) { diff = Math.abs(p - px); best = Number(k); }
  return String(best);
}
function toHex(c) {
  c = String(c || "").trim();
  const m = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) return "#" + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase();
  return c;
}

// 3) editor DOM -> BBCode (works on any DOM-like tree)
function inline(node) {
  let out = "";
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { out += n.nodeValue.replace(/ /g, " "); continue; }
    if (n.nodeType !== 1) continue;
    const tag = n.nodeName.toUpperCase();
    if (tag === "BR") { out += "\n"; continue; }
    if (tag === "DIV" || tag === "P") { const t = inline(n); out += (out && !out.endsWith("\n") ? "\n" : "") + t; continue; }
    let inner = inline(n);
    if (!inner) continue;
    const wraps = [];
    const st = n.style || {};
    const g = a => (n.getAttribute ? n.getAttribute(a) : null);
    if (tag === "B" || tag === "STRONG" || /bold|[6-9]00/.test(st.fontWeight || "")) wraps.push(["B"]);
    if (tag === "I" || tag === "EM" || st.fontStyle === "italic") wraps.push(["I"]);
    if (tag === "U" || /underline/.test(st.textDecorationLine || st.textDecoration || "")) wraps.push(["U"]);
    if (tag === "S" || tag === "STRIKE" || tag === "DEL" || /line-through/.test(st.textDecorationLine || st.textDecoration || "")) wraps.push(["S"]);
    const color = (tag === "FONT" && g("color")) || st.color;
    if (color) wraps.push(["COLOR", toHex(color)]);
    const size = (tag === "FONT" && g("size")) || (st.fontSize ? pxToXf(st.fontSize) : "");
    if (size) wraps.push(["SIZE", size]);
    const face = (tag === "FONT" && g("face")) || (st.fontFamily ? st.fontFamily.split(",")[0].replace(/["']/g, "").trim() : "");
    if (face) wraps.push(["FONT", face]);
    if (tag === "A" && g("href")) wraps.push(["URL", `'${g("href")}'`]);
    for (let k = wraps.length - 1; k >= 0; k--) { const [t, a] = wraps[k]; inner = `[${t}${a ? "=" + a : ""}]${inner}[/${t}]`; }
    out += inner;
  }
  return out;
}

export function htmlToBB(root) {
  const lines = [];
  let loose = null; // inline content before/between <div> lines
  const flushLoose = () => { if (loose !== null) { lines.push(loose); loose = null; } };
  for (const n of root.childNodes) {
    if (n.nodeType === 1 && (n.nodeName === "DIV" || n.nodeName === "P")) {
      flushLoose();
      const onlyBr = n.childNodes.length === 1 && n.firstChild.nodeName === "BR";
      let text = onlyBr ? "" : inline(n).replace(/\n$/, "");
      const al = (n.style?.textAlign || "").toLowerCase();
      if (text && (al === "center" || al === "right")) text = text.split("\n").map(t => `[${al.toUpperCase()}]${t}[/${al.toUpperCase()}]`).join("\n");
      lines.push(text);
    } else if (n.nodeType === 1 && n.nodeName === "BR") {
      lines.push(loose ?? ""); loose = null;
    } else {
      const holder = { childNodes: [n] };
      loose = (loose ?? "") + inline(holder);
    }
  }
  flushLoose();
  return tidy(lines.join("\n"));
}

// remove empty and doubled-up tags the browser leaves behind
export function tidy(bb) {
  let s = bb;
  for (let k = 0; k < 6; k++) {
    const before = s;
    s = s.replace(/\[(B|I|U|S|COLOR|SIZE|FONT|URL|CENTER|RIGHT)(=[^\]]*)?\]\[\/\1\]/gi, "");
    s = s.replace(/\[\/(B|I|U|S)\]\[\1\]/gi, "");              // [/B][B] -> joined
    if (s === before) break;
  }
  return s.replace(/[ \t]+$/gm, "").replace(/\n+$/, "");
}
