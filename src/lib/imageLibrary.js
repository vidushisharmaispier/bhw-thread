// Image library: every hosted image you've made or used, from
//   1) the bhw_images table (AI graphics, and your uploads from now on),
//   2) your saved threads (any image with a real link, including older uploads),
//   3) the thread that's open now.
// Only real links (http/https) are listed; images that exist only in this browser can't be reused elsewhere.

const isHosted = u => /^https?:\/\//i.test(String(u || "").trim()) && !/REPLACE-WITH-HOSTED-URL/i.test(u);
const key = u => String(u).trim().replace(/[?#].*$/, "").toLowerCase();

function threadImages(blocks) {
  const out = [];
  for (const b of blocks || []) {
    if (b.type === "image" && isHosted(b.url)) out.push({ url: b.url.trim(), kind: b.gen?.kind ? "graphic" : "image", spec: b.gen || null });
    if (b.type === "gallery") for (const it of b.items || []) if (isHosted(it.url)) out.push({ url: it.url.trim(), kind: "image" });
    if (b.type === "service" && isHosted(b.image?.url)) out.push({ url: b.image.url.trim(), kind: "image" });
    if (b.type === "spoiler" && isHosted(b.imageUrl)) out.push({ url: b.imageUrl.trim(), kind: "image" });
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
  const add = (item, from) => {
    const k = key(item.url);
    if (hidden.has(k)) return;
    const have = map.get(k);
    if (have) { if (from && !have.from.includes(from)) have.from.push(from); return; }
    map.set(k, { ...item, from: from ? [from] : [] });
  };
  for (const r of dbRows) {
    if (!isHosted(r.url) || r.kind === "hidden") continue;
    add({ url: r.url.trim(), kind: r.kind === "upload" ? "upload" : "graphic", graphic: r.kind && r.kind !== "upload" ? r.kind : "", accountSlot: r.account_slot ?? null, createdAt: r.created_at || "", id: r.id || null });
  }
  for (const e of [...library].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))) {
    for (const im of threadImages(e.blocks)) add({ ...im, kind: im.kind === "graphic" ? "graphic" : "upload", graphic: im.spec?.kind || "", accountSlot: e.accountSlot ?? null, createdAt: e.updatedAt || "" }, e.title || e.threadTitle || "Saved thread");
  }
  if (acc) for (const im of threadImages(acc.blocks)) add({ ...im, kind: im.kind === "graphic" ? "graphic" : "upload", graphic: im.spec?.kind || "", accountSlot: acc.slot ?? null, createdAt: new Date().toISOString() }, "This thread");
  return [...map.values()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

export function filterLibrary(items, { accountSlot = null, scope = "account", type = "all", q = "" } = {}) {
  const s = q.trim().toLowerCase();
  return items.filter(it =>
    (scope !== "account" || it.accountSlot === null || it.accountSlot === accountSlot) &&
    (type === "all" || it.kind === type) &&
    (!s || [it.graphic, it.kind, ...it.from, it.url].join(" ").toLowerCase().includes(s)));
}
