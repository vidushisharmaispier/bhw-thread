import React, { useEffect, useRef, useState } from "react";
import { useStore, activeAcc } from "../store.js";
import { normalizeState } from "../lib/core.js";
import { Logo } from "./controls.jsx";

export default function Topbar() {
  const accounts = useStore(s => s.data.accounts);
  const acc = useStore(activeAcc);
  const canUndo = useStore(s => s.canUndo);
  const canRedo = useStore(s => s.canRedo);
  const saving = useStore(s => s.saving);
  const view = useStore(s => s.view);
  const st = useStore.getState;
  const [menu, setMenu] = useState(false);
  const menuRef = useRef(null);
  const [auth, setAuth] = useState(null); // {enabled, signedIn, user} when the sign-in page is switched on

  useEffect(() => {
    fetch("/__auth/status", { cache: "no-store" })
      .then(r => (r.ok && /json/.test(r.headers.get("content-type") || "") ? r.json() : null))
      .then(a => setAuth(a?.enabled && a.signedIn ? a : null))
      .catch(() => setAuth(null));
  }, []);
  const signOut = () => {
    st().flushHistory();
    window.location.href = "/__auth/logout";
  };

  useEffect(() => {
    const close = e => { if (menuRef.current && !menuRef.current.contains(e.target)) setMenu(false); };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, []);

  const downloadBackup = () => {
    const data = useStore.getState().data;
    const blob = new Blob([JSON.stringify({ ...data, ai: { ...data.ai, key: "", keys: {} } }, null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `bhw-thread-builder-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const restoreBackup = async e => {
    const f = e.target.files?.[0];
    e.target.value = "";
    setMenu(false);
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.accounts)) throw new Error("Not a backup file");
      if (!confirm("Replace your accounts, threads and saved library with this backup?")) return;
      const next = normalizeState(data);
      next.ai = useStore.getState().data.ai;
      next.seedVersion = Math.max(next.seedVersion || 0, 2);
      st().replaceData(next);
      st().toast("Backup restored");
    } catch (err) { st().toast("Restore failed: " + err.message, { err: true }); }
  };

  return (
    <header className="topbar">
      <div className="tb-group">
        <span className="brand-pill">BHW</span>
        <div className="account-select-wrap" title="Active BHW account">
          <Logo acc={acc} />
          <select className="account-select" value={acc.id} onChange={e => { st().switchAccount(e.target.value); st().toast(`Switched to ${accounts.find(a => a.id === e.target.value)?.name}`); }}>
            {accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        <button className="btn btn-accent" onClick={() => st().setView("generator")}>✨ Generate with AI</button>
      </div>
      <div className="tb-group">
        {view === "builder" && <>
          <button className="btn btn-ghost icon-only" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => st().undo()}>↶</button>
          <button className="btn btn-ghost icon-only" title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={() => st().redo()}>↷</button>
          <button className="btn" onClick={() => { st().flushHistory(); st().openModal("preview"); }}>Preview</button>
          <button className="btn" disabled={saving} title="Save (Ctrl+S)" onClick={() => st().quickSave()}>{saving ? "Saving…" : "Save"}</button>
          <button className="btn btn-accent" onClick={() => { st().flushHistory(); st().openModal("export"); }}>Export BBCode</button>
        </>}
        <div className="menu-wrap" ref={menuRef}>
          <button className="btn btn-ghost icon-only" title="More" onClick={() => setMenu(m => !m)}>⋯</button>
          <div className={"menu" + (menu ? " open" : "")} onClick={e => { if (e.target.closest("button")) setMenu(false); }}>
            <button onClick={() => st().openModal("branding")}>🎨 Account branding</button>
            <button onClick={() => st().openModal("sheet")}>📄 Import accounts from Google Sheet</button>
            <div className="menu-sep" />
            <button onClick={downloadBackup}>⬇ Download backup</button>
            <label className="menu-file">⬆ Restore backup<input type="file" accept=".json,application/json" onChange={restoreBackup} /></label>
            <div className="menu-sep" />
            <button className="danger" onClick={() => { if (acc.blocks.length && confirm("Remove all sections from the canvas? (Ctrl+Z to undo)")) st().clearThread(); }}>🗑 Clear this thread</button>
            {auth && <>
              <div className="menu-sep" />
              <button onClick={signOut}>⎋ Sign out{auth.user ? ` (${auth.user})` : ""}</button>
            </>}
          </div>
        </div>
        {auth && (
          <button className="btn btn-ghost signout-btn" title={auth.user ? `Signed in as ${auth.user}` : "Sign out"} onClick={signOut}>
            <span className="su-avatar" aria-hidden="true">{(auth.user || "?").slice(0, 1).toUpperCase()}</span>
            <span>Sign out</span>
          </button>
        )}
      </div>
    </header>
  );
}
