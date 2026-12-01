import { create } from "zustand";
import { immer } from "zustand/middleware/immer";
import {
  createBlockData, normalizeBlock, normalizeState, freshState, normalizeLibEntry, clone, uid,
  exportBBCode, imgStatus, contentKey, brandingOf, BRANDING_KEYS, defaultStyle,
  SEED_ACCOUNTS, SEED_BRANDING, SEED_VERSION, PRESET_THEMES
} from "./lib/core.js";
import { kvGet, kvSet } from "./lib/storage.js";
import { dbReady, dbUpsertThread, dbDeleteThread, dbListThreads, dbListAccounts, dbUpsertAccount, dbUploadImage } from "./lib/supabase.js";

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
  });
  data.seedVersion = SEED_VERSION;
}

// walk every image in a thread: returns [{ blockId, where, item }]
export function imageRefs(acc) {
  const out = [];
  acc.blocks.forEach(b => {
    if (b.type === "image") out.push({ blockId: b.id, where: "self", item: b, label: "Image" });
    if (b.type === "gallery") b.items.forEach((it, i) => out.push({ blockId: b.id, where: i, item: it, label: `Gallery #${i + 1}` }));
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
  selectedId: null,
  modal: null,
  leftTab: "elements",
  toasts: [],
  canUndo: false,
  canRedo: false,
  saving: false,
  aiVariant: 0,

  // ================= init / persistence =================
  init: async () => {
    let data = null;
    const raw = await kvGet("state");
    if (raw) { try { data = normalizeState(typeof raw === "string" ? JSON.parse(raw) : raw); } catch {} }
    if (!data) data = freshState();
    applySeed(data);
    set(s => { s.data = data; s.ready = true; });
    get().refreshUndo();
    if (dbReady) get().syncDb(true);
  },

  // ================= toasts =================
  toast: (msg, opts = {}) => {
    const id = uid("t");
    set(s => { s.toasts = [...s.toasts.slice(-1), { id, msg, err: !!opts.err, action: opts.action || null }]; });
    setTimeout(() => get().dismissToast(id), opts.err || opts.action ? 6000 : 2600);
  },
  dismissToast: id => set(s => { s.toasts = s.toasts.filter(t => t.id !== id); }),

  // ================= ui =================
  openModal: (modal) => set(s => { s.modal = modal; }),
  closeModal: () => set(s => { s.modal = null; }),
  setLeftTab: t => set(s => { s.leftTab = t; }),
  select: id => set(s => { s.selectedId = id; }),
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
  newThread: () => get().doc((acc, s) => { acc.blocks = []; acc.threadTitle = ""; acc.manualBBCode = null; acc.currentLibId = null; s.selectedId = null; }),
  applyGenerated: (out, mode, form) => {
    get().flushHistory();
    get().doc((acc, s) => {
      if (mode === "append") acc.blocks.push(...out.blocks);
      else { acc.blocks = out.blocks; acc.manualBBCode = null; acc.currentLibId = null; }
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
  },
  updateAccount: (id, fn) => {
    set(s => { const a = s.data.accounts.find(x => x.id === id); if (a) { fn(a); a.brandingUpdatedAt = new Date().toISOString(); } });
    const acc = get().data.accounts.find(x => x.id === id);
    if (dbReady && acc) dbUpsertAccount(acc.slot, brandingOf(acc), acc.brandingUpdatedAt).catch(e => console.warn(e));
  },
  setAi: fn => set(s => { fn(s.data.ai); }),
  setSheetUrl: u => set(s => { s.data.sheetUrl = u; }),
  replaceData: data => { Object.keys(hist).forEach(k => delete hist[k]); set(s => { s.data = data; s.selectedId = null; }); get().refreshUndo(); },

  // ================= images =================
  uploadLocalImages: async () => {
    if (!dbReady) return 0;
    const acc = activeAcc(get());
    const refs = imageRefs(acc).filter(r => imgStatus(r.item) === "local");
    const folder = acc.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "images";
    let ok = 0, fail = 0;
    for (const r of refs) {
      try {
        const url = await dbUploadImage(r.item.localData, folder);
        set(s => { const it = locate(activeAcc(s), r); if (it) { it.url = url; it.localData = ""; } });
        ok++;
      } catch (e) { fail++; console.warn(e); }
    }
    if (ok) get().commit();
    if (fail) get().toast(`${fail} image(s) failed to upload. Check the storage bucket in Supabase`, { err: true });
    return ok;
  },

  // ================= library (saved threads) =================
  saveEntry: async ({ asNew, name, isTemplate }) => {
    get().flushHistory();
    if (dbReady && imageRefs(activeAcc(get())).some(r => imgStatus(r.item) === "local")) await get().uploadLocalImages();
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
        title: name, isTemplate: !!isTemplate, blocks: clone(acc.blocks), threadTitle: acc.threadTitle,
        bbcode: exportBBCode(acc).bbcode, accountName: acc.name, accountSlot: acc.slot, updatedAt: now, synced: false
      });
      acc.currentLibId = entry.id;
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
    set(s => { s.saving = true; });
    try {
      const res = await get().saveEntry({ asNew: !existing, name, isTemplate: existing?.isTemplate || false });
      if (res.db) get().toast(`Saved "${name}" ✓`);
      else if (res.dbError) get().toast(`Saved on this computer, but the database save failed: ${res.dbError}`, { err: true });
      else get().toast(`Saved "${name}" on this computer (no database key in .env)`, { err: true });
    } finally { set(s => { s.saving = false; }); }
  },
  openLibEntry: async (entry, asTemplate) => {
    const acc = activeAcc(get());
    if (!asTemplate && acc.currentLibId === entry.id) { get().toast(`"${entry.title}" is already open`); return; }
    // keep the thread you're leaving: update it first if it changed
    const cur = get().data.library.find(x => x.id === acc.currentLibId);
    if (cur && (contentKey(cur.blocks) !== contentKey(acc.blocks) || (cur.threadTitle || "") !== (acc.threadTitle || ""))) {
      try { await get().saveEntry({ asNew: false, name: cur.title, isTemplate: cur.isTemplate }); } catch (e) { console.warn(e); }
    }
    get().flushHistory();
    get().doc((a, s) => {
      a.blocks = clone(entry.blocks).map(b => normalizeBlock({ ...b, id: uid() })).filter(Boolean);
      a.threadTitle = entry.threadTitle || "";
      a.manualBBCode = null;
      a.currentLibId = (!asTemplate && entry.accountSlot === a.slot) ? entry.id : null;
      s.selectedId = null;
    });
    get().toast(asTemplate ? `New thread from "${entry.title}"` : `Opened "${entry.title}"`);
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
  syncDb: async (silent = false) => {
    if (!dbReady) return;
    try {
      for (const id of [...(get().data.libDeleted || [])]) { await dbDeleteThread(id); set(s => { s.data.libDeleted = s.data.libDeleted.filter(x => x !== id); }); }
      const remote = await dbListThreads();
      set(s => {
        const byId = new Map(s.data.library.map(e => [e.id, e]));
        remote.forEach(r => { const l = byId.get(r.id); if (!l || new Date(r.updatedAt) >= new Date(l.updatedAt)) byId.set(r.id, r); });
        s.data.library = [...byId.values()].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      });
      for (const e of get().data.library.filter(x => !x.synced)) {
        await dbUpsertThread(e);
        set(s => { const x = s.data.library.find(y => y.id === e.id); if (x) x.synced = true; });
      }
      const rows = await dbListAccounts();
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
    }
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
