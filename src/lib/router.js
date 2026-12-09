// Links for pages and saved threads:
//   /thread/<id>   a saved thread open in the Builder
//   /builder       the Builder with an unsaved (new) thread
//   /dashboard /research /generator /accounts /saved
// The address bar follows what you open, and opening a link (or Back / Forward) opens that page or thread.

export const PAGES = ["dashboard", "research", "generator", "accounts", "builder", "saved"];

export function parsePath(pathname = "/") {
  const m = String(pathname).match(/^\/thread\/([^/]+)\/?$/);
  if (m) { try { return { thread: decodeURIComponent(m[1]) }; } catch { return { thread: m[1] }; } }
  const p = String(pathname).replace(/^\/+|\/+$/g, "").toLowerCase();
  return PAGES.includes(p) ? { page: p } : {};
}

export function pathFor(view, threadId) {
  if (view === "builder" && threadId) return "/thread/" + encodeURIComponent(threadId);
  return "/" + (PAGES.includes(view) ? view : "builder");
}

// Wire the store to the address bar. `store` is the zustand store; activeAcc picks the open account.
export function startRouter(store, activeAcc) {
  if (typeof window === "undefined" || window.location.protocol === "file:") return () => {};
  let pending = false;   // opening a link right now: don't rewrite the address meanwhile
  let fromUrl = false;   // the change came from the address bar: replace instead of adding history
  let lastPath = null, lastView = null, timer = null;

  const target = s => pathFor(s.view, activeAcc(s)?.currentLibId);

  const write = () => {
    timer = null;
    if (pending) return;
    const s = store.getState();
    const path = target(s);
    if (path === window.location.pathname) { lastPath = path; lastView = s.view; fromUrl = false; return; }
    // a new thread getting its id on Save is the same page, so it doesn't add a Back step
    const sameStep = fromUrl || lastPath === null || (lastView === "builder" && s.view === "builder" && lastPath === "/builder");
    const url = path + window.location.search + window.location.hash;
    if (sameStep) window.history.replaceState(null, "", url); else window.history.pushState(null, "", url);
    fromUrl = false;
    lastPath = path; lastView = s.view;
  };
  const schedule = () => { if (!timer) timer = setTimeout(write, 0); }; // one update per burst of changes

  const apply = async () => {
    const r = parsePath(window.location.pathname);
    const st = store.getState();
    fromUrl = true;
    if (r.thread) {
      pending = true;
      try { await st.openThreadById(r.thread); } finally { pending = false; }
    } else if (r.page) st.setView(r.page);
    schedule();
  };

  const unsub = store.subscribe(schedule);
  const onPop = () => { apply(); };
  window.addEventListener("popstate", onPop);
  apply();
  return () => { unsub(); window.removeEventListener("popstate", onPop); clearTimeout(timer); };
}
