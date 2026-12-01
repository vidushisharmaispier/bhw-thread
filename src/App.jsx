import React, { useEffect } from "react";
import { useStore, activeAcc } from "./store.js";
import { uiAccentLight, uiAccentFor, luminance, hexToRgb } from "./lib/core.js";
import Topbar from "./components/Topbar.jsx";
import LeftPanel from "./components/LeftPanel.jsx";
import Canvas from "./components/Canvas.jsx";
import RightPanel from "./components/RightPanel.jsx";
import Toasts from "./components/Toasts.jsx";
import AIModal from "./components/modals/AIModal.jsx";
import BrandingModal from "./components/modals/BrandingModal.jsx";
import ExportModal from "./components/modals/ExportModal.jsx";
import PreviewModal from "./components/modals/PreviewModal.jsx";
import SaveModal from "./components/modals/SaveModal.jsx";
import SheetModal from "./components/modals/SheetModal.jsx";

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
      if (typing || st.modal) return;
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
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}

export default function App() {
  const ready = useStore(s => s.ready);
  const modal = useStore(s => s.modal);
  useEffect(() => { useStore.getState().init(); }, []);
  useAccountTheme();
  useShortcuts();
  if (!ready) return <div style={{ padding: 40, color: "#6b7280" }}>Loading…</div>;
  return (
    <>
      <Topbar />
      <div className="workspace">
        <LeftPanel />
        <Canvas />
        <RightPanel />
      </div>
      {modal === "ai" && <AIModal />}
      {modal === "branding" && <BrandingModal />}
      {modal === "export" && <ExportModal />}
      {modal === "preview" && <PreviewModal />}
      {modal === "save" && <SaveModal />}
      {modal === "sheet" && <SheetModal />}
      <Toasts />
    </>
  );
}
