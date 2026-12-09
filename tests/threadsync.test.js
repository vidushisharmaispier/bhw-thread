// Opening a shared thread link shows the latest saved version, not an older copy kept in this browser.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { sameThreadContent, threadHash, freshState } from "../src/lib/core.js";

// the store touches a few browser globals; plain stand-ins are enough here
const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
globalThis.window ??= globalThis;
globalThis.window.addEventListener ??= () => {};
globalThis.document ??= { addEventListener() {}, visibilityState: "visible" };
globalThis.localStorage ??= mem();
globalThis.sessionStorage ??= mem();

let remote = [];
const saved = [];
vi.mock("../src/lib/storage.js", () => ({ kvGet: vi.fn(async () => globalThis.__kv ?? null), kvSet: vi.fn(async () => {}) }));
vi.mock("../src/lib/api.js", () => ({ apiFetchThread: vi.fn(), apiAnalyze: vi.fn(), apiHealth: vi.fn(async () => ({ ai: false })) }));
vi.mock("../src/lib/supabase.js", () => ({
  dbReady: true, storageReady: false, storageKeyProblem: "",
  dbUpsertThread: vi.fn(async e => { saved.push(JSON.parse(JSON.stringify(e))); }),
  dbDeleteThread: vi.fn(), dbListThreads: vi.fn(async () => JSON.parse(JSON.stringify(remote))),
  dbListAccounts: vi.fn(async () => []), dbUpsertAccount: vi.fn(async () => {}),
  dbUploadImage: vi.fn(), dbInsertImage: vi.fn(), dbListImages: vi.fn(async () => []), dbHideImage: vi.fn(),
  dbListCompetitors: vi.fn(async () => []), dbInsertCompetitor: vi.fn(), dbUpdateCompetitor: vi.fn(), dbDeleteCompetitor: vi.fn()
}));

const heading = t => ({ id: "b" + Math.random(), type: "heading", title: t });
const entry = (title, at, slot) => ({ id: "t1", accountSlot: slot, accountName: "A", title: "My thread", threadTitle: "", isTemplate: false, status: "draft", blocks: [heading(title)], bbcode: "", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: at, synced: true });
const flush = () => new Promise(r => setTimeout(r, 0));

async function boot({ canvas, local, base }) {
  vi.resetModules();
  const data = freshState();
  const acc = data.accounts[0];
  acc.blocks = [heading(canvas)]; acc.currentLibId = "t1";
  if (base) acc.libBase = { id: "t1", at: base.at, h: threadHash({ blocks: [heading(base.title)], threadTitle: "" }) };
  data.library = [entry(local.title, local.at, acc.slot)];
  data.activeAccountId = acc.id;
  globalThis.__kv = JSON.stringify(data);
  const { useStore } = await import("../src/store.js");
  return { useStore, slot: acc.slot };
}
const canvasTitle = st => { const s = st.getState(); return s.data.accounts.find(a => a.id === s.data.activeAccountId).blocks[0].title; };

describe("thread content compare", () => {
  it("ignores field order and section ids", () => {
    const a = { blocks: [{ id: "x", type: "heading", title: "Hi", size: "7" }], threadTitle: "T" };
    const b = { blocks: [{ size: "7", title: "Hi", type: "heading", id: "y" }], threadTitle: "T" };
    expect(sameThreadContent(a, b)).toBe(true);
    expect(threadHash(a)).toBe(threadHash(b));
    expect(sameThreadContent(a, { ...b, threadTitle: "U" })).toBe(false);
  });
});

describe("shared links and newer versions", () => {
  beforeEach(() => { saved.length = 0; });

  it("a link shows the database version even when this browser has an older copy open", async () => {
    remote = [entry("NEW", "2026-12-09T10:00:00.000Z", 1)];
    const { useStore } = await boot({ canvas: "OLD", local: { title: "OLD", at: "2026-12-08T10:00:00.000Z" } });
    await useStore.getState().init();
    remote[0].accountSlot = useStore.getState().data.accounts[0].slot;
    await useStore.getState().openThreadById("t1");
    await flush();
    expect(canvasTitle(useStore)).toBe("NEW");
  });

  it("an untouched open thread updates by itself; Undo brings the old one back", async () => {
    const { useStore, slot } = await boot({ canvas: "OLD", local: { title: "OLD", at: "2026-12-08T10:00:00.000Z" }, base: { title: "OLD", at: "2026-12-08T10:00:00.000Z" } });
    remote = [entry("NEW", "2026-12-09T10:00:00.000Z", slot)];
    await useStore.getState().init(); await useStore.getState().syncDb(true);
    expect(canvasTitle(useStore)).toBe("NEW");
    useStore.getState().undo();
    expect(canvasTitle(useStore)).toBe("OLD");
  });

  it("unsaved changes are never replaced or saved over the newer version", async () => {
    const { useStore, slot } = await boot({ canvas: "MINE", local: { title: "OLD", at: "2026-12-08T10:00:00.000Z" }, base: { title: "OLD", at: "2026-12-08T10:00:00.000Z" } });
    remote = [entry("NEW", "2026-12-09T10:00:00.000Z", slot)];
    await useStore.getState().init(); await useStore.getState().syncDb(true);
    expect(canvasTitle(useStore)).toBe("MINE");
    expect(useStore.getState().toasts.some(t => /another computer/.test(t.msg) && t.action)).toBe(true);
    await useStore.getState().quickSave();
    const lib = useStore.getState().data.library;
    expect(lib.find(e => e.id === "t1").blocks[0].title).toBe("NEW");
    expect(lib.find(e => e.title === "My thread (my changes)").blocks[0].title).toBe("MINE");
  });

  it("saving your own edits on the latest version still saves normally", async () => {
    const { useStore, slot } = await boot({ canvas: "EDIT", local: { title: "NEW", at: "2026-12-09T10:00:00.000Z" }, base: { title: "NEW", at: "2026-12-09T10:00:00.000Z" } });
    remote = [entry("NEW", "2026-12-09T10:00:00.000Z", slot)];
    await useStore.getState().init(); await useStore.getState().syncDb(true);
    await useStore.getState().quickSave();
    const lib = useStore.getState().data.library;
    expect(lib.length).toBe(1);
    expect(lib[0].blocks[0].title).toBe("EDIT");
  });
});
