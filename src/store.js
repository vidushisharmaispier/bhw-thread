import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import {
  createBlockData, normalizeBlock, normalizeState, freshState, normalizeLibEntry, clone, uid,
  exportBBCode, imgStatus, contentKey, brandingOf, BRANDING_KEYS, defaultStyle,
  SEED_ACCOUNTS, SEED_BRANDING, SEED_VERSION, SEED_SERVICES, PRESET_THEMES, normalizeService, normalizeAccount, nextAccountSlot, sameThreadContent, threadHash
} from "./lib/core.js";
import { kvGet, kvSet } from "./lib/storage.js";
import { parseCompetitorUrl } from "./lib/research.js";
import { bbcodeToBlocks } from "./lib/bbimport.js";
import { apiFetchThread, apiAnalyze, apiHealth } from "./lib/api.js";
import { orderThreads, moveId } from "./lib/threadOrder.js";
import { dbReady, storageReady, storageKeyProblem, dbUpsertThread, dbDeleteThread, dbListThreads, dbListAccounts, dbUpsertAccount, dbUploadImage, dbInsertImage, dbListImages, dbHideImage, dbListCompetitors, dbInsertCompetitor, dbUpdateCompetitor, dbDeleteCompetitor } from "./lib/supabase.js";

export const activeAcc = s => s.data.accounts.find(a => a.id === s.data.activeAccountId) || s.data.accounts[0];

// ---------- undo / redo (kept outside React state) ----------
const hist = {}; // accId -> { undo:[], redo:[], last }
let histTimer = null;
const snap = acc => JSON.stringify({ blocks: acc.blocks, threadTitle: acc.threadTitle, manualBBCode: acc.manualBBCode });
function h(acc) { return (hist[acc.id] ||= { undo: [], redo: [], last: snap(acc) }); }

// ---------- seed: your 4 accounts, logos and logo colors ----------
function applySeed(data) {
  const from = data.seedVersion || 0;
  if (from >= SEED_VERSION) return;
  data.accounts.forEach((acc, i) => {
    const seed = SEED_ACCOUNTS[i];
    if (!seed) return;
    if (!acc.name || /^BHW Account \d$/i.test(acc.name)) acc.name = seed.name;
    if (!acc.prevUrls?.trim() && seed.prevUrls.length) acc.prevUrls = seed.prevUrls.join("\n");
    const br = SEED_BRANDING[acc.slot];
    if (br && from < 2) {
      acc.logo = br.logo;
      acc.theme = { ...br.theme };
      acc.style = { ...acc.style, ...br.style };
      acc.brandingUpdatedAt = new Date().toISOString();
    }
    // v4: premium poster graphics as the default style (your JessiPinkme thread style)
    if (from < 4 && !acc.style.graphics) acc.style = { ...acc.style, graphics: "poster" };
    // v3: services from your account sheet (only if the account has none yet)
    if (from < 3 && !(acc.services || []).length && SEED_SERVICES[acc.slot]?.length) {
      acc.services = SEED_SERVICES[acc.slot].map(normalizeService);
      acc.brandingUpdatedAt = new Date().toISOString();
    }
  });
  data.seedVersion = SEED_VERSION;
}

// walk every image in a thread: returns [{ blockId, where, item }]
// Which saved version the thread on the canvas was opened from (or last saved as). It lets the app tell
// "you have unsaved changes" apart from "someone saved a newer version on another computer".
const ms = x => (x ? new Date(x).getTime() || 0 : 0);
export function canvasBase(acc) { return acc?.currentLibId && acc.libBase?.id === acc.currentLibId ? acc.libBase : null; }
function setBase(acc, entry) { acc.libBase = entry && acc.currentLibId === entry.id ? { id: entry.id, at: entry.updatedAt, h: threadHash(entry) } : null; }
const canvasOf = acc => ({ blocks: acc.blocks, threadTitle: acc.threadTitle });
// the canvas still holds exactly the version it was opened from (no edits since)
const canvasClean = acc => { const b = canvasBase(acc); return !!b && b.h === threadHash(canvasOf(acc)); };
// the canvas is based on the newest saved version this browser knows about
const baseIsLatest = (acc, e) => { const b = canvasBase(acc); return !!b && ms(b.at) >= ms(e.updatedAt); };
let syncing = null, lastSync = 0;

export function imageRefs(acc) {
  const out = [];
  acc.blocks.forEach(b => {
    if (b.type === "image") out.push({ blockId: b.id, where: "self", item: b, label: "Image" });
    if (b.type === "gallery") b.items.forEach((it, i) => out.push({ blockId: b.id, where: i, item: it, label: `Gallery #${i + 1}` }));
    if (b.type === "spoiler") (b.items || []).forEach((it, i) => out.push({ blockId: b.id, where: i, item: it, label: `Spoiler "${b.title || ""}" #${i + 1}` }));
    if (b.type === "service" && imgStatus(b.image) !== "empty") out.push({ blockId: b.id, where: "image", item: b.image, label: `Service: ${b.title}` });
  });
  return out;
}
function locate(acc, ref) {
  const b = acc.blocks.find(x => x.id === ref.blockId);
  if (!b) return null;
  if (ref.where === "self") return b;
  if (ref.where === "image") return b.image;
  return b.items?.[ref.where] || null;
}

export const useStore = create(immer((set, get) => ({
  ready: false,
  data: null,
  view: (() => { try { const v = sessionStorage.getItem("bhw.view"); return ["dashboard","research","generator","accounts","builder","saved"].includes(v) ? v : "builder"; } catch { return "builder"; } })(), // remembered across page refreshes
  selectedId: null,
  modal: null,
  leftTab: "elements",
  toasts: [],
  canUndo: false,
  canRedo: false,
  saving: false,
  aiVariant: 0,
  aiReady: null,          // null = checking, true/false = whether the server has an AI key
  aiInfo: null,           // { provider, label, model, keyEnv } from /api/health (never the key)
  aiLimit: null,          // last quota / rate-limit error from the AI provider
  competitors: [],        // competitor threads (database when connected, otherwise this browser)
  lastGen: null,          // info about the last AI generation (copy check, notes)

  // ================= init / persistence =================
  init: async () => {
    let data = null;
    const raw = await kvGet("state");
    if (raw) { try { data = normalizeState(typeof raw === "string" ? JSON.parse(raw) : raw); } catch {} }
    if (!data) data = freshState();
    applySeed(data);
    // threads opened before the app tracked versions: if the canvas still matches the saved copy, it's based on it
    data.accounts.forEach(a => {
      if (!a.currentLibId || canvasBase(a)) return;
      const e = data.library.find(x => x.id === a.currentLibId);
      if (e && sameThreadContent(canvasOf(a), e)) setBase(a, e);
    });
    set(s => { s.data = data; s.ready = true; });
    get().refreshUndo();
    if (dbReady) get().syncDb(true);
    set(s => { s.competitors = data.competitors || []; });
    get().loadCompetitors();
    apiHealth().then(h => set(s => { s.aiReady = !!h.ai; s.aiModel = h.model; s.aiInfo = { provider: h.provider, label: h.label, model: h.model, keyEnv: h.keyEnv }; }))
      .catch(() => set(s => { s.aiReady = false; s.aiInfo = null; }));
    // coming back to the tab: fetch what was saved on other computers in the meantime
    if (dbReady && typeof document !== "undefined" && !window.__syncOnFocus) {
      window.__syncOnFocus = true;
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && Date.now() - lastSync > 15000) get().syncDb(true);
      });
    }
    if (typeof window !== "undefined" && !window.__aiLimitHook) {
      window.__aiLimitHook = true;
      window.addEventListener("ai-limit", ev => set(s => { s.aiLimit = { ...ev.detail, at: Date.now() }; }));
    }
  },
  clearAiLimit: () => set(s => { s.aiLimit = null; }),

  // ================= competitor research =================
  loadCompetitors: async () => {
    if (!dbReady) return;
    try { const rows = await dbListCompetitors(); set(s => { s.competitors = rows; }); }
    catch (e) { console.warn("Competitors:", e.message); }
  },
  _saveCompetitorsLocal: () => { if (!dbReady) set(s => { s.data.competitors = clone(s.competitors); }); },
  addCompetitorUrls: async text => {
    const lines = String(text || "").split(/[\s,]+/).map(x => x.trim()).filter(Boolean);
    const added = [], skipped = [];
    const seen = new Set(get().competitors.map(c => c.url_normalized));
    for (const line of lines) {
      const p = parseCompetitorUrl(line);
      if (!p.ok) { skipped.push({ url: line, reason: p.error }); continue; }
      if (seen.has(p.normalized)) { skipped.push({ url: line, reason: "Already in your list" }); continue; }
      seen.add(p.normalized);
      const row = { url: p.url, url_normalized: p.normalized, site: p.site, status: "pending", title: null, error: null, raw_content: null, analysis: null };
      try {
        const saved = dbReady ? await dbInsertCompetitor(row) : { ...row, id: uid("c"), created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
        set(s => { s.competitors.unshift(saved); });
        added.push(saved);
      } catch (e) { skipped.push({ url: line, reason: e.message }); }
    }
    get()._saveCompetitorsLocal();
    return { added, skipped };
  },
  updateCompetitor: async (id, patch) => {
    if (patch.url) {
      const p = parseCompetitorUrl(patch.url);
      if (!p.ok) throw new Error(p.error);
      if (get().competitors.some(c => c.id !== id && c.url_normalized === p.normalized)) throw new Error("Another saved URL already points to this thread");
      patch = { ...patch, url: p.url, url_normalized: p.normalized, site: p.site };
    }
    const saved = dbReady ? await dbUpdateCompetitor(id, patch) : { ...get().competitors.find(c => c.id === id), ...patch, updated_at: new Date().toISOString() };
    set(s => { const i = s.competitors.findIndex(c => c.id === id); if (i >= 0) s.competitors[i] = saved; });
    get()._saveCompetitorsLocal();
    return saved;
  },
  deleteCompetitor: async id => {
    if (dbReady) await dbDeleteCompetitor(id);
    set(s => { s.competitors = s.competitors.filter(c => c.id !== id); });
    get()._saveCompetitorsLocal();
  },
  // fetch (if needed) + AI analysis
  analyzeCompetitor: async id => {
    let c = get().competitors.find(x => x.id === id);
    if (!c) return;
    const upd = patch => get().updateCompetitor(id, patch);
    try {
      await upd({ status: "analyzing", error: null });
      let raw = c.raw_content;
      if (!raw || (!raw.text && !raw.html)) {
        const f = await apiFetchThread(c.url);
        if (f.needsCapture) {
          // BHW blocks servers (Cloudflare): let Gemini open the thread itself and analyze it in one step
          try {
            const r = await apiAnalyze({ url: c.url });
            await upd({ status: "analyzed", analysis: r.analysis, raw_content: r.raw, title: c.title || r.title || r.analysis?.title || null, error: null });
            return { ok: true, via: "url" };
          } catch (e) {
            if (e.code !== "url_unreadable") throw e;
            const reason = `${f.reason}. ${e.message}`;
            await upd({ status: "needs_capture", error: reason });
            return { needsCapture: true, reason };
          }
        }
        raw = f;
        await upd({ raw_content: raw, title: raw.title || c.title });
      }
      const { analysis } = await apiAnalyze({ url: c.url, title: raw.title || c.title, text: raw.text, html: raw.html, metrics: { ...(raw.metrics || {}), imageSizes: (raw.images || []).slice(0, 12).map(i => i.width && i.height ? `${i.width}x${i.height}` : "?") } });
      await upd({ status: "analyzed", analysis, title: c.title || raw.title || analysis.title || null, error: null });
      return { ok: true };
    } catch (e) {
      try { await upd({ status: "failed", error: e.message }); } catch {}
      throw e;
    }
  },
  // Generator: paste one competitor URL -> reuse an earlier analysis of the same thread, or add + analyze it now
  analyzeUrl: async url => {
    const p = parseCompetitorUrl(url);
    if (!p.ok) throw new Error(p.error || "That isn't a thread link");
    let c = get().competitors.find(x => x.url_normalized === p.normalized);
    if (!c) { const r = await get().addCompetitorUrls(p.url); c = r.added[0] || get().competitors.find(x => x.url_normalized === p.normalized); }
    if (!c) throw new Error("Couldn't add that URL");
    if (c.status === "analyzed" && c.analysis) return { competitor: c, reused: true };
    const r = await get().analyzeCompetitor(c.id);
    c = get().competitors.find(x => x.id === c.id);
    if (r?.needsCapture) { const e = new Error(r.reason); e.code = "needs_capture"; e.competitorId = c.id; throw e; }
    return { competitor: c, reused: false };
  },
  // content captured from the browser button or pasted by hand
  saveCapture: async payload => {
    const p = parseCompetitorUrl(payload.url || "");
    let c = p.ok ? get().competitors.find(x => x.url_normalized === p.normalized) : null;
    const raw = { title: payload.title || "", text: payload.text || "", html: payload.html || "", images: payload.images || [], metrics: payload.metrics || {} };
    if (!c) {
      if (p.ok) { const r = await get().addCompetitorUrls(p.url); c = r.added[0] || get().competitors.find(x => x.url_normalized === p.normalized); }
      else {
        const row = { url: payload.url || "(pasted content)", url_normalized: "manual:" + uid("m"), site: "manual", status: "pending", title: payload.title || "Pasted thread", raw_content: null, analysis: null };
        const saved = dbReady ? await dbInsertCompetitor(row) : { ...row, id: uid("c"), created_at: new Date().toISOString() };
        set(s => { s.competitors.unshift(saved); });
        c = saved;
      }
    }
    await get().updateCompetitor(c.id, { raw_content: raw, title: raw.title || c.title, status: "pending", error: null });
    return c.id;
  },
  setView: v => set(s => { s.view = v; }),

  // ================= toasts =================
  toast: (msg, opts = {}) => {
    const id = uid("t");
    set(s => { s.toasts = [...s.toasts.slice(-1), { id, msg, err: !!opts.err, action: opts.action || null }]; });
    setTimeout(() => get().dismissToast(id), opts.ms || (opts.err || opts.action ? 6000 : 2600));
  },
  dismissToast: id => set(s => { s.toasts = s.toasts.filter(t => t.id !== id); }),

  // ================= ui =================
  modalArg: null,
  openModal: (modal, arg = null) => set(s => { s.modal = modal; s.modalArg = arg; }),
  closeModal: () => set(s => { s.modal = null; }),
  setLeftTab: t => set(s => { s.leftTab = t; }),
  select: id => set(s => { s.selectedId = id; }),
  fontPreview: null, // { id, font } while you hover a font in the side panel: the post shows it, nothing is saved
  setFontPreview: v => set(s => { s.fontPreview = v; }),
  libLoaded: false, // saved threads have been loaded from the database (or there's none)
  inlineAll: (() => { try { return localStorage.getItem("bhw.inlineAll") === "1"; } catch { return false; } })(),
  // how the post is shown: zoom (0.5–2) and screen size (desktop / tablet / mobile); remembered per browser
  postView: (() => {
    try {
      const v = JSON.parse(localStorage.getItem("bhw.view") || "{}");
      return { zoom: Math.min(2, Math.max(0.5, Number(v.zoom) || 1)), device: ["desktop", "tablet", "mobile"].includes(v.device) ? v.device : "desktop", fit: v.fit !== false };
    } catch { return { zoom: 1, device: "desktop", fit: true }; }
  })(),
  // fit = shrink the post to the space available (follows the window); any manual zoom turns it off
  fitZoom: {}, // per view: { canvas, preview }
  setFitZoom: (name, z) => { if (Math.abs((get().fitZoom[name] ?? 1) - z) > 0.004) set(s => { s.fitZoom[name] = z; }); },
  setFit: on => set(s => { s.postView.fit = !!on; try { localStorage.setItem("bhw.view", JSON.stringify(s.postView)); } catch {} }),
  setZoom: z => set(s => { s.postView.zoom = Math.min(2, Math.max(0.5, Math.round(Number(z) * 100) / 100 || 1)); s.postView.fit = false; try { localStorage.setItem("bhw.view", JSON.stringify(s.postView)); } catch {} }),
  // side panels in the Builder: shown or hidden (remembered per browser). On narrow screens they slide over the post instead.
  panels: (() => { try { const v = JSON.parse(localStorage.getItem("bhw.panels") || "{}"); return { left: v.left !== false, right: v.right !== false }; } catch { return { left: true, right: true }; } })(),
  drawer: null, // "left" | "right" while a side panel is slid open over the post (narrow screens)
  togglePanel: side => set(s => { s.panels[side] = !s.panels[side]; try { localStorage.setItem("bhw.panels", JSON.stringify(s.panels)); } catch {} }),
  setDrawer: d => set(s => { s.drawer = d; }),
  setDevice: d => set(s => { if (["desktop", "tablet", "mobile"].includes(d)) s.postView.device = d; try { localStorage.setItem("bhw.view", JSON.stringify(s.postView)); } catch {} }),
  toggleInlineAll: () => set(s => { s.inlineAll = !s.inlineAll; try { localStorage.setItem("bhw.inlineAll", s.inlineAll ? "1" : "0"); } catch {} }),
  togglePreviewTheme: () => set(s => { s.data.previewTheme = s.data.previewTheme === "light" ? "dark" : "light"; }),

  // ================= history =================
  commit: (coalesce = false) => {
    const push = () => {
      const acc = activeAcc(get());
      const hh = h(acc);
      const cur = snap(acc);
      if (cur === hh.last) return;
      hh.undo.push(hh.last);
      if (hh.undo.length > 120) hh.undo.shift();
      hh.redo = [];
      hh.last = cur;
      get().refreshUndo();
    };
    clearTimeout(histTimer);
    if (coalesce) { histTimer = setTimeout(() => { histTimer = null; push(); }, 450); set(s => { s.canUndo = true; }); }
    else { histTimer = null; push(); }
  },
  flushHistory: () => { if (histTimer) { clearTimeout(histTimer); histTimer = null; get().commit(false); } },
  refreshUndo: () => { const hh = h(activeAcc(get())); set(s => { s.canUndo = hh.undo.length > 0; s.canRedo = hh.redo.length > 0; }); },
  applySnap: str => {
    const d = JSON.parse(str);
    set(s => {
      const acc = activeAcc(s);
      acc.blocks = d.blocks.map(normalizeBlock).filter(Boolean);
      acc.threadTitle = d.threadTitle || "";
      acc.manualBBCode = d.manualBBCode ?? null;
      if (s.selectedId && !acc.blocks.some(b => b.id === s.selectedId)) s.selectedId = null;
    });
  },
  undo: () => {
    get().flushHistory();
    const hh = h(activeAcc(get()));
    if (!hh.undo.length) return;
    hh.redo.push(hh.last); hh.last = hh.undo.pop();
    get().applySnap(hh.last); get().refreshUndo();
  },
  redo: () => {
    const hh = h(activeAcc(get()));
    if (!hh.redo.length) return;
    hh.undo.push(hh.last); hh.last = hh.redo.pop();
    get().applySnap(hh.last); get().refreshUndo();
  },

  // ================= document edits =================
  doc: (fn, coalesce = false) => { set(s => { fn(activeAcc(s), s); }); get().commit(coalesce); },
  updateBlock: (id, fn, coalesce = true) => get().doc(acc => { const b = acc.blocks.find(x => x.id === id); if (b) fn(b, acc); }, coalesce),
  addBlock: (type, index, overrides) => {
    const s0 = get();
    const acc0 = activeAcc(s0);
    const b = createBlockData(type, overrides);
    if (type === "cta" && !overrides) {
      if (acc0.contact) b.subtext = acc0.contact;
      const tg = (acc0.contact || "").match(/@[\w\d_]{3,}/);
      b.url = acc0.website || (tg ? tg[0] : "");
    }
    get().doc((acc, s) => {
      const sel = acc.blocks.findIndex(x => x.id === s.selectedId);
      const at = index ?? (sel >= 0 ? sel + 1 : acc.blocks.length);
      acc.blocks.splice(at, 0, b);
      s.selectedId = b.id;
    });
    return b.id;
  },
  // Pasted BBCode -> editable sections. mode: "insert" (after the selected section), "replace" (whole thread), or { replaceId }
  importBBCode: (text, mode = "insert") => {
    const blocks = bbcodeToBlocks(text);
    if (!blocks.length) { get().toast("Nothing to import: that BBCode is empty", { err: true }); return 0; }
    get().flushHistory();
    get().doc((acc, s) => {
      if (mode === "replace") { acc.blocks = blocks; acc.manualBBCode = null; }
      else if (mode && mode.replaceId) {
        const i = acc.blocks.findIndex(b => b.id === mode.replaceId);
        acc.blocks.splice(i < 0 ? acc.blocks.length : i, i < 0 ? 0 : 1, ...blocks);
      } else {
        const sel = acc.blocks.findIndex(x => x.id === s.selectedId);
        acc.blocks.splice(sel >= 0 ? sel + 1 : acc.blocks.length, 0, ...blocks);
      }
      s.selectedId = blocks[0].id;
      s.view = "builder";
    });
    const raw = blocks.filter(b => b.type === "custom").length;
    get().toast(`Added ${blocks.length} editable section${blocks.length === 1 ? "" : "s"}${raw ? ` (${raw} kept as raw BBCode)` : ""}. Ctrl+Z to undo`);
    return blocks.length;
  },
  insertBlocks: (blocks, index) => {
    const fresh = blocks.map(x => normalizeBlock({ ...clone(x), id: uid() })).filter(Boolean);
    if (!fresh.length) return;
    get().doc((acc, s) => {
      const sel = acc.blocks.findIndex(x => x.id === s.selectedId);
      const at = index ?? (sel >= 0 ? sel + 1 : acc.blocks.length);
      acc.blocks.splice(at, 0, ...fresh);
      s.selectedId = fresh[fresh.length - 1].id;
    });
  },
  duplicateBlock: id => get().doc((acc, s) => {
    const i = acc.blocks.findIndex(b => b.id === id);
    if (i < 0) return;
    const copy = { ...clone(acc.blocks[i]), id: uid() };
    acc.blocks.splice(i + 1, 0, copy);
    s.selectedId = copy.id;
  }),
  deleteBlock: id => {
    get().doc((acc, s) => {
      const i = acc.blocks.findIndex(b => b.id === id);
      if (i < 0) return;
      acc.blocks.splice(i, 1);
      if (s.selectedId === id) s.selectedId = null;
    });
    get().toast("Section deleted. Ctrl+Z to undo");
  },
  moveBlock: (id, dir) => get().doc(acc => {
    const i = acc.blocks.findIndex(b => b.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= acc.blocks.length) return;
    [acc.blocks[i], acc.blocks[j]] = [acc.blocks[j], acc.blocks[i]];
  }),
  moveBlockTo: (id, to) => get().doc(acc => {
    const i = acc.blocks.findIndex(b => b.id === id);
    if (i < 0) return;
    const [b] = acc.blocks.splice(i, 1);
    if (to > i) to--;
    acc.blocks.splice(Math.max(0, Math.min(to, acc.blocks.length)), 0, b);
  }),
  setThreadTitle: t => get().doc(acc => { acc.threadTitle = t; }, true),
  setManual: val => get().doc(acc => { acc.manualBBCode = val; }),
  clearThread: () => get().doc((acc, s) => { acc.blocks = []; s.selectedId = null; }),
  newThread: () => get().doc((acc, s) => { acc.blocks = []; acc.threadTitle = ""; acc.manualBBCode = null; acc.currentLibId = null; acc.origin = "manual"; s.selectedId = null; }),
  applyAiThread: (res, ctx) => {
    get().flushHistory();
    get().doc((acc, s) => {
      acc.blocks = res.blocks.map(normalizeBlock).filter(Boolean);
      acc.threadTitle = res.threadTitle || acc.threadTitle;
      acc.manualBBCode = null; acc.currentLibId = null; acc.origin = "ai";
      acc.genContext = ctx;
      s.selectedId = null;
      s.view = "builder";
      s.lastGen = { notes: res.notes || "", overlaps: res.overlaps || [], design: res.design || null, at: Date.now() };
    });
  },
  applyGenerated: (out, mode, form) => {
    get().flushHistory();
    get().doc((acc, s) => {
      if (mode === "append") acc.blocks.push(...out.blocks);
      else { acc.blocks = out.blocks; acc.manualBBCode = null; acc.currentLibId = null; }
      acc.origin = "ai";
      if (!acc.threadTitle || mode !== "append") acc.threadTitle = out.threadTitle;
      if (form.contact && !acc.contact) acc.contact = form.contact;
      acc.lastForm = { ...form };
      s.selectedId = null;
      s.aiVariant++;
    });
  },

  // ================= accounts =================
  switchAccount: id => {
    get().flushHistory();
    set(s => { s.data.activeAccountId = id; s.selectedId = null; });
    get().refreshUndo();
    get().reconcileOpenThread();
  },
  // Add a new BHW account. It gets the next free slot and syncs to the database like the others.
  addAccount: ({ name, rank } = {}) => {
    const nm = String(name || "").trim();
    if (!nm) return null;
    const d = get().data;
    if (d.accounts.some(a => a.name.trim().toLowerCase() === nm.toLowerCase())) { get().toast(`You already have an account called "${nm}"`, { err: true }); return null; }
    const slot = nextAccountSlot(d.accounts, d.removedAccounts || [], d.library);
    const acc = normalizeAccount({ name: nm, rank: String(rank || "").trim() || "Jr. VIP" }, slot);
    acc.brandingUpdatedAt = new Date().toISOString();
    get().flushHistory();
    set(s => { s.data.accounts.push(acc); s.data.activeAccountId = acc.id; s.selectedId = null; });
    get().refreshUndo();
    if (dbReady) dbUpsertAccount(acc.slot, brandingOf(acc), acc.brandingUpdatedAt).catch(e => console.warn(e));
    get().toast(`Added ${nm}. Add its logo, colours and services next`);
    return acc;
  },
  // Remove an account. Its saved threads stay in Saved threads; the slot is never reused.
  removeAccount: id => {
    const d = get().data;
    const acc = d.accounts.find(a => a.id === id);
    if (!acc) return;
    if (d.accounts.length <= 1) { get().toast("You need at least one account", { err: true }); return; }
    const now = new Date().toISOString();
    set(s => {
      s.data.accounts = s.data.accounts.filter(a => a.id !== id);
      s.data.removedAccounts = [...new Set([...(s.data.removedAccounts || []), acc.slot])];
      if (s.data.activeAccountId === id) { s.data.activeAccountId = s.data.accounts[0].id; s.selectedId = null; }
    });
    delete hist[id];
    get().refreshUndo();
    if (dbReady) dbUpsertAccount(acc.slot, { ...brandingOf(acc), removed: true }, now).catch(e => console.warn(e));
    get().toast(`Removed ${acc.name}. Its saved threads are still in Saved threads`);
  },
  updateAccount: (id, fn) => {
    set(s => { const a = s.data.accounts.find(x => x.id === id); if (a) { fn(a); a.brandingUpdatedAt = new Date().toISOString(); } });
    const acc = get().data.accounts.find(x => x.id === id);
    if (dbReady && acc) dbUpsertAccount(acc.slot, brandingOf(acc), acc.brandingUpdatedAt).catch(e => console.warn(e));
  },
  // Drag a saved thread up/down: dragId goes before targetId (or after it)
  reorderThread: (dragId, targetId, after) => {
    const acc = activeAcc(get());
    const mine = get().data.library.filter(e => e.accountSlot === acc.slot);
    const ids = orderThreads(mine, acc.threadOrder).map(e => e.id);
    const next = moveId(ids, dragId, targetId, after);
    if (next === ids) return;
    get().updateAccount(acc.id, a => { a.threadOrder = next; });
  },
  setAi: fn => set(s => { fn(s.data.ai); }),
  setSheetUrl: u => set(s => { s.data.sheetUrl = u; }),
  replaceData: data => { Object.keys(hist).forEach(k => delete hist[k]); set(s => { s.data = data; s.selectedId = null; }); get().refreshUndo(); },

  // ================= images =================
  uploadLocalImages: async () => {
    if (!storageReady) return 0;
    const acc = activeAcc(get());
    const refs = imageRefs(acc).filter(r => imgStatus(r.item) === "local");
    const folder = acc.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "images";
    let ok = 0, fail = 0;
    for (const r of refs) {
      try {
        const url = await dbUploadImage(r.item.localData, folder);
        set(s => { const it = locate(activeAcc(s), r); if (it) { it.url = url; it.localData = ""; } });
        // remember it in the image library (bhw_images) so it can be reused in other threads
        if (dbReady && !r.item.gen) dbInsertImage({ account_slot: acc.slot, kind: "upload", url }).catch(() => {});
        ok++;
      } catch (e) { fail++; console.warn(e); }
    }
    if (ok) get().commit();
    if (fail) get().toast(`${fail} image(s) failed to upload. Check the storage bucket in Supabase`, { err: true });
    return ok;
  },

  // ================= image library (reuse images you already have) =================
  libImages: { rows: [], loading: false, error: "", loadedAt: 0 },
  loadImageLibrary: async (force = false) => {
    const cur = get().libImages;
    if (cur.loading || (!force && cur.loadedAt && Date.now() - cur.loadedAt < 60000)) return;
    set(s => { s.libImages.loading = true; s.libImages.error = ""; });
    try {
      const rows = dbReady ? await dbListImages(undefined, 300) : [];
      set(s => { s.libImages = { rows, loading: false, error: "", loadedAt: Date.now() }; });
    } catch (e) {
      set(s => { s.libImages.loading = false; s.libImages.error = e.message; s.libImages.loadedAt = Date.now(); });
    }
  },
  // Remove an image from the library. The file stays online, so threads that use it keep working.
  hideLibraryImage: async url => {
    const marker = { id: "hidden-" + uid(), kind: "hidden", url, created_at: new Date().toISOString() };
    set(s => { s.libImages.rows.push(marker); });
    try {
      await dbHideImage(url);
      get().toast("Removed from your image library");
    } catch (e) {
      set(s => { s.libImages.rows = s.libImages.rows.filter(r => r.id !== marker.id); });
      get().toast(`Couldn't remove the image: ${e.message}`);
    }
  },
  // Remove several images from the library at once (one message at the end)
  hideLibraryImages: async urls => {
    const list = [...new Set(urls)].filter(Boolean);
    if (!list.length) return;
    const markers = list.map(url => ({ id: "hidden-" + uid(), kind: "hidden", url, created_at: new Date().toISOString() }));
    set(s => { s.libImages.rows.push(...markers); });
    let failed = 0;
    for (let i = 0; i < list.length; i++) {
      try { await dbHideImage(list[i]); }
      catch { failed++; set(s => { s.libImages.rows = s.libImages.rows.filter(r => r.id !== markers[i].id); }); }
    }
    get().toast(failed ? `Removed ${list.length - failed} of ${list.length} images. ${failed} couldn't be removed; try again` : `Removed ${list.length} image${list.length === 1 ? "" : "s"} from your image library`, failed ? { err: true } : undefined);
  },
  // Use a library image: replaces the selected image, adds to the selected gallery / service, or inserts a new image section
  useLibraryImage: url => {
    const s0 = get();
    const sel = activeAcc(s0).blocks.find(b => b.id === s0.selectedId);
    if (sel?.type === "image") {
      get().updateBlock(sel.id, d => { d.url = url; d.localData = ""; d.useAttach = false; d.attachId = ""; delete d.gen; }, false);
      get().toast("Image replaced");
    } else if (sel?.type === "gallery" || sel?.type === "spoiler") {
      get().updateBlock(sel.id, d => { (d.items = d.items || []).push({ localData: "", url, attachId: "", useAttach: false, caption: "" }); }, false);
      get().toast(sel.type === "spoiler" ? "Added inside the spoiler" : "Added to the gallery");
    } else if (sel?.type === "service") {
      get().updateBlock(sel.id, d => { d.image = { localData: "", url, attachId: "", useAttach: false }; }, false);
      get().toast("Service image set");
    } else {
      get().insertBlocks([createBlockData("image", { url })]);
      get().toast("Image added to the thread");
    }
  },

  // ================= library (saved threads) =================
  saveEntry: async ({ asNew, name, isTemplate }) => {
    get().flushHistory();
    const localImgs = imageRefs(activeAcc(get())).filter(r => imgStatus(r.item) === "local").length;
    if (storageReady && localImgs) await get().uploadLocalImages();
    else if (localImgs) get().toast(`${localImgs} image(s) stay in this browser only: uploads are off because ${storageKeyProblem || "VITE_SUPABASE_ANON_KEY is empty in .env"}`, { err: true });
    const now = new Date().toISOString();
    let entryId = null;
    set(s => {
      const acc = activeAcc(s);
      let entry = !asNew ? s.data.library.find(e => e.id === acc.currentLibId) : null;
      if (!entry) {
        entry = normalizeLibEntry({ id: uid("t"), accountSlot: acc.slot, accountName: acc.name, createdAt: now });
        s.data.library.unshift(entry);
      }
      Object.assign(entry, {
        title: name, isTemplate: !!isTemplate, status: acc.origin === "ai" ? "generated" : (entry.status || "draft"), blocks: clone(acc.blocks), threadTitle: acc.threadTitle,
        bbcode: exportBBCode(acc).bbcode, accountName: acc.name, accountSlot: acc.slot, updatedAt: now, synced: false
      });
      acc.currentLibId = entry.id;
      setBase(acc, entry);
      entryId = entry.id;
    });
    if (!dbReady) return { db: false };
    try {
      await dbUpsertThread(get().data.library.find(e => e.id === entryId));
      set(s => { const e = s.data.library.find(x => x.id === entryId); if (e) e.synced = true; });
      return { db: true };
    } catch (e) { return { db: false, dbError: e.message }; }
  },
  quickSave: async () => {
    const s0 = get();
    const acc = activeAcc(s0);
    if (!acc.blocks.length && acc.manualBBCode == null) { s0.toast("Nothing to save yet. Add some sections first", { err: true }); return; }
    const existing = s0.data.library.find(e => e.id === acc.currentLibId);
    const name = existing?.title || acc.threadTitle?.trim() || acc.blocks.find(b => b.type === "heading")?.title || "Untitled thread";
    if (existing && !sameThreadContent(canvasOf(acc), existing) && canvasBase(acc) && !baseIsLatest(acc, existing)) {
      // a newer version was saved on another computer after this one was opened
      if (canvasClean(acc)) { // nothing changed here: saving would only undo their changes
        get().toast(`A newer version of "${name}" was saved on another computer`, { err: true, action: { label: "Load it", fn: () => get().loadLatestSaved() } });
        return;
      }
      set(s => { s.saving = true; });
      try {
        const res = await get().saveEntry({ asNew: true, name: `${name} (my changes)`, isTemplate: false });
        get().toast(`"${name}" was saved on another computer after you opened it, so yours is saved as a copy: "${name} (my changes)"`, { err: !res.db && !!res.dbError });
      } finally { set(s => { s.saving = false; }); }
      return;
    }
    set(s => { s.saving = true; });
    try {
      const res = await get().saveEntry({ asNew: !existing, name, isTemplate: existing?.isTemplate || false });
      if (res.db) get().toast(`Saved "${name}" ✓`);
      else if (res.dbError) get().toast(`Saved on this computer, but the database save failed: ${res.dbError}`, { err: true });
      else get().toast(`Saved "${name}" on this computer (this offline version has no database)`, { err: true });
    } finally { set(s => { s.saving = false; }); }
  },
  openLibEntry: async (entry, asTemplate) => {
    const acc = activeAcc(get());
    if (!asTemplate && acc.currentLibId === entry.id) { get().toast(`"${entry.title}" is already open`); return; }
    // keep the thread you're leaving: update it first if it changed
    // (unless the canvas is an older, untouched version: then there's nothing of yours to keep, and saving it
    // would undo what was saved on another computer. Edits made on an older version are kept as a copy.)
    const cur = get().data.library.find(x => x.id === acc.currentLibId);
    if (cur && !sameThreadContent(canvasOf(acc), cur) && !(canvasClean(acc) && !baseIsLatest(acc, cur))) {
      try {
        if (baseIsLatest(acc, cur)) await get().saveEntry({ asNew: false, name: cur.title, isTemplate: cur.isTemplate });
        else {
          await get().saveEntry({ asNew: true, name: `${cur.title} (my changes)`, isTemplate: false });
          get().toast(`"${cur.title}" was saved on another computer, so your unsaved changes were kept as "${cur.title} (my changes)"`, { err: true });
        }
      } catch (e) { console.warn(e); }
    }
    get().flushHistory();
    get().doc((a, s) => {
      a.blocks = clone(entry.blocks).map(b => normalizeBlock({ ...b, id: uid() })).filter(Boolean);
      a.threadTitle = entry.threadTitle || "";
      a.manualBBCode = null;
      a.currentLibId = (!asTemplate && entry.accountSlot === a.slot) ? entry.id : null;
      setBase(a, entry);
      a.origin = asTemplate ? "manual" : (entry.status === "generated" ? "ai" : "manual");
      s.selectedId = null;
    });
    get().toast(asTemplate ? `New thread from "${entry.title}"` : `Opened "${entry.title}"`);
  },
  duplicateLibEntry: async id => {
    const src = get().data.library.find(x => x.id === id);
    if (!src) return;
    const now = new Date().toISOString();
    const copy = normalizeLibEntry({ ...clone(src), id: uid("t"), title: `${src.title} (copy)`, createdAt: now, updatedAt: now, synced: false });
    set(s => { s.data.library.unshift(copy); });
    if (dbReady) {
      try { await dbUpsertThread(copy); set(s => { const e = s.data.library.find(x => x.id === copy.id); if (e) e.synced = true; }); }
      catch (e) { get().toast("Database: " + e.message, { err: true }); }
    }
    get().toast(`Duplicated "${src.title}"`);
  },
  // open a saved thread from any page (switches to its account first)
  openFromLibrary: async (id, asTemplate = false) => {
    const e = get().data.library.find(x => x.id === id);
    if (!e) return;
    if (!asTemplate) {
      const acc = get().data.accounts.find(a => a.slot === e.accountSlot);
      if (acc && acc.id !== get().data.activeAccountId) get().switchAccount(acc.id);
    }
    await get().openLibEntry(e, asTemplate);
    set(s => { s.view = "builder"; });
  },
  toggleTemplate: async id => {
    set(s => { const e = s.data.library.find(x => x.id === id); if (e) { e.isTemplate = !e.isTemplate; e.updatedAt = new Date().toISOString(); e.synced = false; } });
    if (dbReady) {
      try { await dbUpsertThread(get().data.library.find(x => x.id === id)); set(s => { const e = s.data.library.find(x => x.id === id); if (e) e.synced = true; }); }
      catch (e) { get().toast("Database: " + e.message, { err: true }); }
    }
  },
  deleteLibEntry: async id => {
    const e = get().data.library.find(x => x.id === id);
    if (!e) return;
    set(s => {
      s.data.library = s.data.library.filter(x => x.id !== id);
      s.data.accounts.forEach(a => { if (a.currentLibId === id) a.currentLibId = null; });
    });
    if (e.synced) {
      if (dbReady) { try { await dbDeleteThread(id); } catch { set(s => { s.data.libDeleted = [...(s.data.libDeleted || []), id]; }); } }
      else set(s => { s.data.libDeleted = [...(s.data.libDeleted || []), id]; });
    }
  },
  syncDb: (silent = false) => {
    if (!dbReady) return Promise.resolve();
    if (syncing) return syncing;
    lastSync = Date.now();
    syncing = get()._syncDb(silent).finally(() => { syncing = null; lastSync = Date.now(); });
    return syncing;
  },
  _syncDb: async (silent = false) => {
    try {
      for (const id of [...(get().data.libDeleted || [])]) { await dbDeleteThread(id); set(s => { s.data.libDeleted = s.data.libDeleted.filter(x => x !== id); }); }
      const remote = await dbListThreads();
      set(s => {
        const byId = new Map(s.data.library.map(e => [e.id, e]));
        remote.forEach(r => { const l = byId.get(r.id); if (!l || new Date(r.updatedAt) >= new Date(l.updatedAt)) byId.set(r.id, r); });
        s.data.library = [...byId.values()].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
        s.libLoaded = true;
      });
      get().reconcileOpenThread();
      for (const e of get().data.library.filter(x => !x.synced)) {
        await dbUpsertThread(e);
        set(s => { const x = s.data.library.find(y => y.id === e.id); if (x) x.synced = true; });
      }
      const rows = await dbListAccounts();
      // accounts added or removed in another browser
      for (const r of rows) {
        const slot = Number(r.slot);
        const d = get().data;
        const removedHere = (d.removedAccounts || []).includes(slot);
        const local = d.accounts.find(a => a.slot === slot);
        if (r.data?.removed) {
          if (local && d.accounts.length > 1 && (!local.brandingUpdatedAt || new Date(r.updated_at) >= new Date(local.brandingUpdatedAt))) {
            set(s => {
              s.data.accounts = s.data.accounts.filter(a => a.slot !== slot);
              s.data.removedAccounts = [...new Set([...(s.data.removedAccounts || []), slot])];
              if (!s.data.accounts.some(a => a.id === s.data.activeAccountId)) s.data.activeAccountId = s.data.accounts[0].id;
            });
          } else if (!local && !removedHere) set(s => { s.data.removedAccounts = [...(s.data.removedAccounts || []), slot]; });
        } else if (!local && !removedHere && slot > 0) {
          const acc = normalizeAccount({ ...r.data, slot }, slot);
          acc.brandingUpdatedAt = r.updated_at;
          set(s => { s.data.accounts.push(acc); s.data.accounts.sort((a, b) => a.slot - b.slot); });
        } else if (!local && removedHere) {
          await dbUpsertAccount(slot, { ...r.data, removed: true }, new Date().toISOString()); // removed here while offline
        }
      }
      for (const acc of get().data.accounts) {
        const r = rows.find(x => x.slot === acc.slot);
        if (r && (!acc.brandingUpdatedAt || new Date(r.updated_at) > new Date(acc.brandingUpdatedAt))) {
          set(s => {
            const a = s.data.accounts.find(x => x.id === acc.id);
            BRANDING_KEYS.forEach(k => { if (r.data[k] !== undefined) a[k] = r.data[k]; });
            a.theme = { ...PRESET_THEMES[0], ...a.theme }; delete a.theme.name;
            a.style = { ...defaultStyle(), ...a.style };
            a.brandingUpdatedAt = r.updated_at;
          });
        } else if (!r || new Date(acc.brandingUpdatedAt) > new Date(r.updated_at)) {
          await dbUpsertAccount(acc.slot, brandingOf(acc), acc.brandingUpdatedAt || new Date().toISOString());
        }
      }
      if (!silent) get().toast("Synced with database");
    } catch (e) {
      console.warn("Database sync failed:", e.message);
      if (!silent) get().toast("Database sync failed: " + e.message, { err: true });
    } finally {
      if (!get().libLoaded) set(s => { s.libLoaded = true; });
    }
  },
  // Put the saved version of the open thread on the canvas (Undo brings back what was there).
  loadLatestSaved: (msg) => {
    const acc = activeAcc(get());
    const e = get().data.library.find(x => x.id === acc.currentLibId);
    if (!e) return;
    get().flushHistory();
    get().doc((a, s) => {
      a.blocks = clone(e.blocks).map(b => normalizeBlock({ ...b, id: uid() })).filter(Boolean);
      a.threadTitle = e.threadTitle || "";
      a.manualBBCode = null;
      setBase(a, e);
      s.selectedId = null;
    });
    get().toast(msg || `Loaded the latest saved version of "${e.title}"`, { action: { label: "Undo", fn: () => get().undo() } });
  },
  // After new data arrives from the database: if the open thread was saved again on another computer,
  // show that version (when nothing was changed here) or offer it (when you have unsaved changes).
  reconcileOpenThread: () => {
    const acc = activeAcc(get());
    const e = acc.currentLibId && get().data.library.find(x => x.id === acc.currentLibId);
    const b = canvasBase(acc);
    if (!e || !b || ms(e.updatedAt) <= ms(b.at)) return;
    if (sameThreadContent(canvasOf(acc), e)) { set(s => { setBase(activeAcc(s), e); }); return; }
    if (canvasClean(acc)) { get().loadLatestSaved(`"${e.title}" was updated on another computer. Showing the latest version`); return; }
    if (b.warnedAt === e.updatedAt) return; // already told you about this version
    set(s => { const x = canvasBase(activeAcc(s)); if (x) x.warnedAt = e.updatedAt; });
    get().toast(`"${e.title}" was saved on another computer. You have unsaved changes here`, { err: true, ms: 15000, action: { label: "Load latest", fn: () => get().loadLatestSaved() } });
  },
  // Open a saved thread from its link (/thread/<id>). It waits for the database (up to 20 s) so it shows the
  // latest saved version, not an older copy this browser kept from a previous visit.
  openThreadById: async id => {
    const find = () => get().data.library.find(e => e.id === id);
    if (dbReady && !get().libLoaded) {
      await new Promise(done => {
        const stop = useStore.subscribe(s => { if (s.libLoaded) { stop(); done(); } });
        setTimeout(() => { stop(); done(); }, 20000);
      });
    }
    const e = find();
    if (!e) {
      get().toast("That thread wasn't found. It may have been deleted, or it's only saved in another browser", { err: true });
      set(s => { s.view = "saved"; });
      return false;
    }
    const acc = get().data.accounts.find(a => a.slot === e.accountSlot);
    if (acc && acc.currentLibId === id) { // already open in its account
      if (acc.id !== get().data.activeAccountId) get().switchAccount(acc.id);
      const a = activeAcc(get());
      if (sameThreadContent(canvasOf(a), e)) { if (!baseIsLatest(a, e)) set(s => { setBase(activeAcc(s), e); }); }
      else if (!baseIsLatest(a, e)) get().loadLatestSaved(`Showing the latest saved version of "${e.title}"`); // the canvas had an older copy
      // otherwise: your own unsaved changes on the latest version stay on screen
      set(s => { s.view = "builder"; });
      return true;
    }
    await get().openFromLibrary(id);
    return true;
  }
})));

// Debounced save of everything to IndexedDB
let saveT = null;
useStore.subscribe((s, prev) => {
  if (!s.ready || s.data === prev.data) return;
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    kvSet("state", JSON.stringify(useStore.getState().data)).then(ok => {
      if (!ok) useStore.getState().toast("Browser storage is full. Use image URLs instead of uploads", { err: true });
    });
  }, 300);
});
window.addEventListener("beforeunload", () => { if (saveT) { clearTimeout(saveT); kvSet("state", JSON.stringify(useStore.getState().data)); } });
// keep the open page after a refresh (per browser tab)
useStore.subscribe(s => { try { sessionStorage.setItem("bhw.view", s.view); } catch {} });
