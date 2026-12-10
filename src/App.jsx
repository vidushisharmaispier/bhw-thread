import React, { useEffect } from "react";
import { useStore, activeAcc } from "./store.js";
import { uiAccentLight, uiAccentFor, luminance, hexToRgb } from "./lib/core.js";
import Topbar from "./components/Topbar.jsx";
import LeftPanel from "./components/LeftPanel.jsx";
import Canvas from "./components/Canvas.jsx";
import RightPanel from "./components/RightPanel.jsx";
import Toasts from "./components/Toasts.jsx";
import NavRail from "./components/NavRail.jsx";
import { useMedia, RIGHT_DRAWER_Q, LEFT_DRAWER_Q } from "./lib/useMedia.js";
import Dashboard from "./components/pages/Dashboard.jsx";
import Accounts from "./components/pages/Accounts.jsx";
import SavedThreads from "./components/pages/SavedThreads.jsx";
import Research from "./components/pages/Research.jsx";
import Generator from "./components/pages/Generator.jsx";
import AIModal from "./components/modals/AIModal.jsx";
import BrandingModal from "./components/modals/BrandingModal.jsx";
import ExportModal from "./components/modals/ExportModal.jsx";
import PreviewModal from "./components/modals/PreviewModal.jsx";
import SaveModal from "./components/modals/SaveModal.jsx";
import SheetModal from "./components/modals/SheetModal.jsx";
import ImportModal from "./components/modals/ImportModal.jsx";
import { looksLikeBBCode } from "./lib/bbimport.js";
import { startRouter } from "./lib/router.js";

// Active account's colors drive the whole UI
function useAccountTheme() {
  const primary = useStore(s => s.ready ? activeAcc(s).theme.primary : "#E5A00D");
  const previewTheme = useStore(s => s.data?.previewTheme);
  useEffect(() => {
    const root = document.documentElement;
    const accent = uiAccentLight(primary);
    root.style.setProperty("--ui-accent", accent);
    root.style.setProperty("--ui-accent-ink", luminance(accent) > 0.6 ? "#1c1f24" : "#ffffff");
    const [r, g, b] = hexToRgb(accent);
    root.style.setProperty("--ui-accent-soft", `rgba(${r},${g},${b},0.10)`);
    const dark = previewTheme !== "light";
    root.style.setProperty("--pv-link", dark ? uiAccentFor(primary) : uiAccentLight(primary));
    root.setAttribute("data-preview-theme", dark ? "dark" : "light");
  }, [primary, previewTheme]);
}

function useShortcuts() {
  useEffect(() => {
    const onKey = e => {
      const st = useStore.getState();
      const tag = (e.target.tagName || "").toLowerCase();
      const typing = tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (e.key === "Escape") {
        if (st.modal) return st.closeModal();
        if (st.selectedId && !typing) st.select(null);
        return;
      }
      if (mod && k === "s") { e.preventDefault(); if (!st.modal) st.quickSave(); return; }
      if (typing || st.modal || st.view !== "builder") return;
      const id = st.selectedId;
      if (mod && !e.shiftKey && k === "z") { e.preventDefault(); st.undo(); }
      else if (mod && (k === "y" || (e.shiftKey && k === "z"))) { e.preventDefault(); st.redo(); }
      else if (mod && k === "d" && id) { e.preventDefault(); st.duplicateBlock(id); }
      else if ((e.key === "Delete" || e.key === "Backspace") && id) { e.preventDefault(); st.deleteBlock(id); }
      else if (e.altKey && e.key === "ArrowUp" && id) { e.preventDefault(); st.moveBlock(id, -1); }
      else if (e.altKey && e.key === "ArrowDown" && id) { e.preventDefault(); st.moveBlock(id, 1); }
      else if (!e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && id) {
        const blocks = activeAcc(st).blocks;
        const i = blocks.findIndex(b => b.id === id);
        const n = blocks[i + (e.key === "ArrowUp" ? -1 : 1)];
        if (n) { e.preventDefault(); st.select(n.id); }
      }
    };
    document.addEventListener("keydown", onKey);
    // Ctrl+V of BBCode on the editor -> editable sections
    const onPaste = e => {
      const st = useStore.getState();
      const tag = (e.target.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || e.target.isContentEditable) return;
      if (st.modal || st.view !== "builder") return;
      const text = e.clipboardData?.getData("text/plain") || "";
      if (!looksLikeBBCode(text)) return;
      e.preventDefault();
      st.importBBCode(text);
    };
    document.addEventListener("paste", onPaste);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("paste", onPaste); };
  }, []);
}

// The "Send to BHW Builder" bookmark opens the app with ?capture=1 and posts the thread to it
function useCaptureListener() {
  const ready = useStore(s => s.ready);
  useEffect(() => {
    if (!ready || !/[?&]capture=1/.test(window.location.search) || !window.opener) return;
    let done = false;
    const ping = setInterval(() => { try { window.opener.postMessage({ type: "bhw-ready" }, "*"); } catch {} }, 500);
    const stop = setTimeout(() => clearInterval(ping), 20000);
    const onMsg = async e => {
      if (done || !e.data || e.data.type !== "bhw-capture") return;
      done = true; clearInterval(ping);
      const st = useStore.getState();
      st.setView("research");
      try {
        const id = await st.saveCapture(e.data);
        try { e.source?.postMessage({ type: "bhw-captured" }, "*"); } catch {}
        st.toast("Thread captured. Analyzing…");
        if (st.aiReady !== false) await st.analyzeCompetitor(id).then(() => st.toast("Analysis ready")).catch(err => st.toast(err.message, { err: true }));
      } catch (err) { st.toast("Capture failed: " + err.message, { err: true }); }
      window.history.replaceState(null, "", window.location.pathname);
    };
    window.addEventListener("message", onMsg);
    return () => { clearInterval(ping); clearTimeout(stop); window.removeEventListener("message", onMsg); };
  }, [ready]);
}
// The Builder: Add/Images/Saved panel, the post, and section settings. On a laptop the panels get narrower
// (and can be hidden); on smaller screens they slide over the post instead of taking a column.
function Workspace() {
  const panels = useStore(s => s.panels);
  const drawer = useStore(s => s.drawer);
  const selected = useStore(s => !!s.selectedId);
  const rightNarrow = useMedia(RIGHT_DRAWER_Q);
  const leftNarrow = useMedia(LEFT_DRAWER_Q);
  useEffect(() => { // a drawer left open makes no sense once the panel has its own column again
    const d = useStore.getState().drawer;
    if ((d === "right" && !rightNarrow) || (d === "left" && !leftNarrow)) useStore.getState().setDrawer(null);
  }, [rightNarrow, leftNarrow]);
  useEffect(() => {
    const onKey = e => { if (e.key === "Escape" && useStore.getState().drawer) useStore.getState().setDrawer(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const cls = ["workspace",
    leftNarrow ? "left-drawer" + (drawer === "left" ? " left-open" : "") : (panels.left ? "" : "no-left"),
    rightNarrow ? "right-drawer" + (drawer === "right" || selected ? " right-open" : "") : (panels.right ? "" : "no-right")
  ].filter(Boolean).join(" ");
  return (
    <div className={cls}>
      <LeftPanel />
      <Canvas />
      <RightPanel />
    </div>
  );
}

// /only for redeploy
export default function App() {
  const ready = useStore(s => s.ready);
  const modal = useStore(s => s.modal);
  const view = useStore(s => s.view);

  useEffect(() => { useStore.getState().init(); }, []);
  useEffect(() => { if (ready) return startRouter(useStore, activeAcc); }, [ready]); // /thread/<id> links
  useAccountTheme();
  useShortcuts();
  useCaptureListener();
  if (!ready) return <div style={{ padding: 40, color: "#6b7280" }}>Loading…</div>;
  return (
    <>
      <Topbar />
      <div className="app-body">
        <NavRail />
        {view === "builder" && (
          <Workspace />
        )}
        {view === "dashboard" && <Dashboard />}
        {view === "research" && <Research />}
        {view === "generator" && <Generator />}
        {view === "accounts" && <Accounts />}
        {view === "saved" && <SavedThreads />}
      </div>
      {modal === "ai" && <AIModal />}
      {modal === "branding" && <BrandingModal />}
      {modal === "export" && <ExportModal />}
      {modal === "preview" && <PreviewModal />}
      {modal === "save" && <SaveModal />}
      {modal === "sheet" && <SheetModal />}
      {modal === "import" && <ImportModal />}
      <Toasts />
    </>
  );
}
