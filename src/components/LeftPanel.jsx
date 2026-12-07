import React, { useState } from "react";
import { useStore, activeAcc } from "../store.js";
import { BLOCK_DEFS, BLOCK_LABEL, PALETTE_GROUPS, blockSummary } from "../lib/core.js";
import { dnd, clearDropMarkers } from "../lib/dnd.js";
import ImageLibrary from "./ImageLibrary.jsx";

function Palette() {
  const addBlock = useStore(s => s.addBlock);
  return (
    <>
      <button className="btn btn-sm" style={{ width: "100%", margin: "2px 0 10px" }} onClick={() => useStore.getState().openModal("import")} title="Turn BBCode into editable sections">📋 Paste BBCode</button>
      {PALETTE_GROUPS.map(([title, types]) => (
        <div className="pal-group" key={title}>
          <div className="pal-title">{title}</div>
          {types.map(type => {
            const d = BLOCK_DEFS.find(x => x.type === type);
            return (
              <div key={type} className="pal-row" draggable title={`Add ${d.label}`}
                onDragStart={e => { dnd.data = { kind: "new", type }; e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", type); }}
                onDragEnd={() => { dnd.data = null; clearDropMarkers(); }}
                onClick={() => addBlock(type)}>
                <span className="pal-ic">{d.icon}</span><span>{d.label}</span><span className="pal-add">+</span>
              </div>
            );
          })}
        </div>
      ))}
      <div className="hint" style={{ margin: "14px 4px 0" }}>Click to add, or drag onto the post. You can also drop images from your computer.</div>
    </>
  );
}

function SavedCard({ e, acc, isCurrent }) {
  const st = useStore.getState;
  const [open, setOpen] = useState(false);
  return (
    <div className={"saved-item" + (isCurrent ? " current" : "")} title={isCurrent ? "Open now" : "Click to open"}
      onClick={ev => { if (ev.target.closest("button, .layer-item, input")) return; st().openLibEntry(e, false); }}>
      <div className="nm">{e.isTemplate ? "★ " : ""}{e.title}</div>
      <div className="dt">{e.accountName || "Account " + e.accountSlot} · {e.blocks.length} sections · {new Date(e.updatedAt).toLocaleDateString()}</div>
      {isCurrent && <div className="open-now">● Open now</div>}
      <div className="acts">
        <button className="btn btn-xs" title="Start a NEW thread from this layout" onClick={() => st().openLibEntry(e, true)}>Use as template</button>
        <button className="btn btn-xs" onClick={() => setOpen(o => !o)}>{open ? "Sections ▴" : "Sections ▾"}</button>
        <button className="btn btn-xs" title={e.isTemplate ? "Unmark template" : "Mark as template"} onClick={() => st().toggleTemplate(e.id)}>{e.isTemplate ? "★" : "☆"}</button>
        <button className="btn btn-xs btn-danger" title="Delete" onClick={() => { if (confirm(`Delete "${e.title}"? This can't be undone.`)) st().deleteLibEntry(e.id); }}>✕</button>
      </div>
      {open && (
        <div style={{ marginTop: 7, display: "flex", flexDirection: "column", gap: 3 }}>
          <div className="hint">Click + or drag a section onto the post</div>
          {e.blocks.map(b => (
            <div key={b.id} className="layer-item" draggable title="Drag onto the post"
              onDragStart={ev => { dnd.data = { kind: "lib", block: b }; ev.dataTransfer.effectAllowed = "copy"; ev.dataTransfer.setData("text/plain", b.id); }}
              onDragEnd={() => { dnd.data = null; clearDropMarkers(); }}>
              <span className="lt">{BLOCK_LABEL[b.type]}</span>
              <span className="ls">{blockSummary(b, acc) || "—"}</span>
              <button className="mini-btn" title="Add to current thread" onClick={() => { st().insertBlocks([b]); st().toast(`${BLOCK_LABEL[b.type]} added`); }}>＋</button>
            </div>
          ))}
          <button className="btn btn-xs" style={{ alignSelf: "flex-start", marginTop: 3 }} onClick={() => { st().insertBlocks(e.blocks); st().toast("All sections added"); }}>＋ Add all sections</button>
        </div>
      )}
    </div>
  );
}

function Library() {
  const acc = useStore(activeAcc);
  const library = useStore(s => s.data.library);
  const [filter, setFilter] = useState("account");
  const [q, setQ] = useState("");
  let items = [...library].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  if (filter === "account") items = items.filter(e => e.accountSlot === acc.slot);
  if (filter === "templates") items = items.filter(e => e.isTemplate);
  if (q.trim()) items = items.filter(e => (e.title + " " + e.threadTitle + " " + e.accountName).toLowerCase().includes(q.toLowerCase().trim()));
  return (
    <>
      <input className="inp" placeholder="Search saved threads…" style={{ marginBottom: 8 }} value={q} onChange={e => setQ(e.target.value)} />
      <div className="seg" style={{ marginBottom: 8 }}>
        {[["account", "This account"], ["all", "All"], ["templates", "★ Templates"]].map(([k, l]) =>
          <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>)}
      </div>
      {!items.length && <div className="hint">{library.length ? "Nothing matches this filter." : "No saved threads yet. Press Save after building a thread and it appears here."}</div>}
      {items.map(e => <SavedCard key={e.id} e={e} acc={acc} isCurrent={acc.currentLibId === e.id} />)}
      <button className="btn btn-sm btn-block" style={{ marginTop: 8 }} onClick={() => useStore.getState().openModal("save")}>Save as a new copy…</button>
    </>
  );
}

export default function LeftPanel() {
  const tab = useStore(s => s.leftTab);
  const setTab = useStore(s => s.setLeftTab);
  return (
    <aside className="left-pane">
      <div className="tabs">
        <button className={"tab" + (tab === "elements" ? " active" : "")} onClick={() => setTab("elements")}>Add</button>
        <button className={"tab" + (tab === "images" ? " active" : "")} onClick={() => setTab("images")}>Images</button>
        <button className={"tab" + (tab === "library" ? " active" : "")} onClick={() => setTab("library")}>Saved threads</button>
      </div>
      <div className="tab-body active">{tab === "elements" ? <Palette /> : tab === "images" ? <ImageLibrary /> : <Library />}</div>
    </aside>
  );
}
