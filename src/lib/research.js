// Competitor research helpers: URL handling (site adapters), browser capture button, copy check.

// Site adapters: add more forums here later (same shape).
export const SITES = [
  {
    id: "blackhatworld", label: "BlackHatWorld",
    match: u => /(^|\.)blackhatworld\.com$/i.test(u.hostname),
    // threads look like /seo/some-title.1234567/  -> key on the numeric id
    key: u => { const m = u.pathname.match(/\.(\d+)\/?(?:page-\d+\/?)?$/) || u.pathname.match(/threads\/(?:[^/]*\.)?(\d+)/); return m ? `blackhatworld:${m[1]}` : null; },
    isThread: u => !/^\/(forums|members|tags|search|whats-new|categories)\//i.test(u.pathname) && (/\.(\d+)\/?(page-\d+\/?)?$/.test(u.pathname) || /\/threads\//.test(u.pathname))
  }
];

export function parseCompetitorUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return { ok: false, error: "Empty URL" };
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s); } catch { return { ok: false, error: "Not a valid URL" }; }
  if (!/^https?:$/.test(u.protocol)) return { ok: false, error: "Only http(s) links" };
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(u.hostname)) return { ok: false, error: "Not a valid website address" };
  const site = SITES.find(x => x.match(u));
  if (site && !site.isThread(u)) return { ok: false, error: `That ${site.label} link isn't a thread` };
  const clean = `${u.protocol}//${u.hostname.replace(/^www\./, "www.")}${u.pathname.replace(/\/page-\d+\/?$/, "/")}`;
  const normalized = (site && site.key(u)) || `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`.toLowerCase();
  return { ok: true, url: clean, normalized, site: site ? site.id : "other" };
}

// One-click "Send to Builder" bookmark: runs on the competitor thread page in YOUR browser
// (so Cloudflare isn't a problem), reads the first post and sends it to the app.
export function bookmarkletSource(appUrl) {
  const fn = function (APP) {
    var h = document.querySelector("h1.p-title-value");
    var w = document.querySelector("article.message .bbWrapper") || document.querySelector(".bbWrapper");
    if (!w) { alert("Open a forum thread first, then click this button."); return; }
    var imgs = [].map.call(w.querySelectorAll("img"), function (i) { return { src: i.getAttribute("data-src") || i.currentSrc || i.src, width: i.naturalWidth || i.width || null, height: i.naturalHeight || i.height || null }; });
    var p = {
      type: "bhw-capture", url: location.href.split("#")[0], title: ((h && h.innerText) || document.title).trim(),
      html: w.innerHTML.replace(/\s+/g, " ").slice(0, 60000), text: w.innerText.slice(0, 30000), images: imgs,
      metrics: { images: imgs.length, tables: w.querySelectorAll("table").length, spoilers: w.querySelectorAll(".bbCodeSpoiler").length, quotes: w.querySelectorAll("blockquote").length, links: w.querySelectorAll("a").length }
    };
    try { navigator.clipboard.writeText(JSON.stringify(p)); } catch (e) {}
    var win = window.open(APP + "/?capture=1", "bhwbuilder");
    var sent = false;
    function onMsg(e) {
      if (!e.data) return;
      if (e.data.type === "bhw-ready" && !sent) { sent = true; win.postMessage(p, "*"); }
      if (e.data.type === "bhw-captured") { window.removeEventListener("message", onMsg); }
    }
    window.addEventListener("message", onMsg);
    setTimeout(function () { if (!sent) alert("Thread copied. If the builder didn't open, go to Competitor Research → Paste capture."); }, 8000);
  };
  return "javascript:(" + fn.toString().replace(/\s*\n\s*/g, " ") + ")(" + JSON.stringify(appUrl) + ");void 0";
}

// Accept a pasted capture (JSON from the bookmark) or raw content
export function parsePastedCapture(text) {
  const s = String(text || "").trim();
  if (s.startsWith("{")) {
    try { const j = JSON.parse(s); if (j.type === "bhw-capture" || j.html || j.text) return j; } catch {}
  }
  const isHtml = /<\w+[^>]*>/.test(s), isBB = /\[(b|img|url|color|size|table|spoiler)[^\]]*\]/i.test(s);
  return { title: "", text: isHtml ? "" : s, html: isHtml || isBB ? s : "", format: isHtml ? "html" : isBB ? "bbcode" : "text", metrics: contentMetrics(s) };
}
export function contentMetrics(s) {
  s = String(s || "");
  return {
    images: (s.match(/<img\b|\[IMG/gi) || []).length,
    tables: (s.match(/<table\b|\[TABLE/gi) || []).length,
    spoilers: (s.match(/bbCodeSpoiler|\[SPOILER/gi) || []).length,
    quotes: (s.match(/<blockquote\b|\[QUOTE/gi) || []).length,
    links: (s.match(/<a\b|\[URL/gi) || []).length
  };
}

// ---------- copy check: flags phrases (8+ words) that also appear in competitor text ----------
const words = s => String(s || "").replace(/<[^>]+>/g, " ").replace(/\[[^\]]*\]/g, " ").toLowerCase().match(/[a-z0-9$%']+/g) || [];
export function blockPlainText(b) {
  const out = [];
  const walk = v => { if (typeof v === "string") out.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => { if (!["id", "type", "localData", "url", "gen", "layout", "align", "style", "color", "font", "size"].includes(k)) walk(x); }); };
  walk(b);
  return out.join(" ");
}
export function copyOverlaps(generatedText, sourceTexts, n = 8) {
  const src = new Set();
  sourceTexts.forEach(t => { const w = words(t); for (let i = 0; i + n <= w.length; i++) src.add(w.slice(i, i + n).join(" ")); });
  const g = words(generatedText);
  const hits = [];
  let i = 0;
  while (i + n <= g.length) {
    if (src.has(g.slice(i, i + n).join(" "))) {
      let j = i + n;
      while (j < g.length && src.has(g.slice(j - n + 1, j + 1).join(" "))) j++;
      hits.push(g.slice(i, j).join(" "));
      i = j;
    } else i++;
  }
  return hits;
}
