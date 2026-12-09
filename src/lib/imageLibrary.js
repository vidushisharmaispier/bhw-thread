// Image library: every hosted image you've made or used, from
//   1) the bhw_images table (AI graphics, and your uploads from now on),
//   2) your saved threads (any image with a real link, including older uploads),
//   3) the thread that's open now.
// Only real links (http/https) are listed; images that exist only in this browser can't be reused elsewhere.

const isHosted = u => /^https?:\/\//i.test(String(u || "").trim()) && !/REPLACE-WITH-HOSTED-URL/i.test(u);
const key = u => String(u).trim().replace(/[?#].*$/, "").toLowerCase();

// [IMG]link[/IMG] inside any text of a section (custom BBCode, text, quotes…)
const IMG_RE = /\[IMG[^\]]*\]\s*(https?:\/\/[^\s\[\]"<>]+)\s*\[\/IMG\]/gi;
function bbImages(value, out) {
  if (typeof value === "string") { for (const m of value.matchAll(IMG_RE)) if (isHosted(m[1])) out.push({ url: m[1].trim(), kind: "image" }); }
  else if (Array.isArray(value)) value.forEach(v => bbImages(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach(v => bbImages(v, out));
}

function threadImages(blocks) {
  const out = [];
  for (const b of blocks || []) {
    bbImages(b, out);
    if (b.type === "image" && isHosted(b.url)) out.push({ url: b.url.trim(), kind: b.gen?.kind ? "graphic" : "image", spec: b.gen || null });
    if (b.type === "gallery") for (const it of b.items || []) if (isHosted(it.url)) out.push({ url: it.url.trim(), kind: "image" });
    if (b.type === "service" && isHosted(b.image?.url)) out.push({ url: b.image.url.trim(), kind: "image" });
    if (b.type === "spoiler") {
      if (isHosted(b.imageUrl)) out.push({ url: b.imageUrl.trim(), kind: "image" });
      for (const it of b.items || []) if (isHosted(it.url)) out.push({ url: it.url.trim(), kind: "image" });
    }
  }
  return out;
}

// URLs removed from the library ('hidden' rows in bhw_images)
export function hiddenKeys(dbRows = []) {
  return new Set(dbRows.filter(r => r.kind === "hidden" && r.url).map(r => key(r.url)));
}

export function collectLibrary({ dbRows = [], library = [], acc = null } = {}) {
  const map = new Map();
  const hidden = hiddenKeys(dbRows);
  // from: names of the threads it's in; threadIds: their ids (for the thread filter)
  const add = (item, from, threadId) => {
    const k = key(item.url);
    if (hidden.has(k)) return;
    const have = map.get(k);
    if (have) {
      if (from && !have.from.includes(from)) have.from.push(from);
      if (threadId && !have.threadIds.includes(threadId)) have.threadIds.push(threadId);
      if (!have.id && item.id) have.id = item.id;
      return;
    }
    map.set(k, { ...item, from: from ? [from] : [], threadIds: threadId ? [threadId] : [] });
  };
  for (const r of dbRows) {
    if (!isHosted(r.url) || r.kind === "hidden") continue;
    add({ url: r.url.trim(), kind: r.kind === "upload" ? "upload" : "graphic", graphic: r.kind && r.kind !== "upload" ? r.kind : "", accountSlot: r.account_slot ?? null, createdAt: r.created_at || "", id: r.id || null });
  }
  for (const e of [...library].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))) {
    for (const im of threadImages(e.blocks)) add({ ...im, kind: im.kind === "graphic" ? "graphic" : "upload", graphic: im.spec?.kind || "", accountSlot: e.accountSlot ?? null, createdAt: e.updatedAt || "" }, e.title || e.threadTitle || "Saved thread", e.id);
  }
  if (acc) for (const im of threadImages(acc.blocks)) add({ ...im, kind: im.kind === "graphic" ? "graphic" : "upload", graphic: im.spec?.kind || "", accountSlot: acc.slot ?? null, createdAt: new Date().toISOString() }, "This thread", acc.currentLibId || "__open__");
  return [...map.values()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

// a thread id pasted as a link (…/thread/t_abc123) or on its own (t_abc123)
export function threadIdFrom(text) {
  const m = String(text || "").trim().match(/(?:\/thread\/)?(t_[a-z0-9]+)\/?$/i);
  return m ? m[1] : "";
}

// threadId: only images used in that thread. q also matches an image's id, or a thread id.
export function filterLibrary(items, { accountSlot = null, scope = "account", type = "all", q = "", threadId = "" } = {}) {
  const s = q.trim().toLowerCase();
  return items.filter(it =>
    (threadId || scope !== "account" || it.accountSlot === null || it.accountSlot === accountSlot) &&
    (!threadId || (it.threadIds || []).includes(threadId)) &&
    (type === "all" || it.kind === type) &&
    (!s || [it.graphic, it.kind, ...it.from, it.url, it.id || "", ...(it.threadIds || [])].join(" ").toLowerCase().includes(s)));
}
