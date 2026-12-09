import React, { useEffect, useMemo, useState } from "react";
import { useStore, activeAcc } from "../store.js";
import { collectLibrary, filterLibrary, threadIdFrom } from "../lib/imageLibrary.js";
import { createBlockData } from "../lib/core.js";
import { dnd, clearDropMarkers } from "../lib/dnd.js";

// Images you already have (graphics, uploads, images in saved threads): click or drag to reuse
export default function ImageLibrary() {
  const st = useStore.getState;
  const acc = useStore(activeAcc);
  const accounts = useStore(s => s.data.accounts);
  const library = useStore(s => s.data.library);
  const lib = useStore(s => s.libImages);
  const selected = useStore(s => activeAcc(s).blocks.find(b => b.id === s.selectedId));
  const [scope, setScope] = useState("account");
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const [threadId, setThreadId] = useState(""); // "" = all threads
  const [picking, setPicking] = useState(false);  // selection mode for deleting several images
  const [picked, setPicked] = useState(() => new Set());
  const [lastPick, setLastPick] = useState(null);
  useEffect(() => { st().loadImageLibrary(); }, []); // eslint-disable-line

  const all = useMemo(() => collectLibrary({ dbRows: lib.rows, library, acc }), [lib.rows, library, acc]);
  const items = filterLibrary(all, { accountSlot: acc.slot, scope, type, q, threadId });
  // threads that have images, for the Thread filter (this account's, or all when "All accounts")
  const threadOpts = useMemo(() => {
    const counts = new Map();
    all.forEach(it => (it.threadIds || []).forEach(id => counts.set(id, (counts.get(id) || 0) + 1)));
    const list = library.filter(e => counts.has(e.id) && (scope === "all" || e.accountSlot === acc.slot))
      .sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))
      .map(e => [e.id, `${e.title || e.threadTitle || "Untitled"} · ${e.id} (${counts.get(e.id)})`]);
    if (!acc.currentLibId && counts.has("__open__")) list.unshift(["__open__", `Open thread, not saved yet (${counts.get("__open__")})`]);
    if (threadId && !list.some(([id]) => id === threadId)) list.unshift([threadId, `${threadId} (no images)`]);
    return list;
  }, [all, library, scope, acc.slot, acc.currentLibId, threadId]);
  const onSearch = v => {
    const id = threadIdFrom(v);
    if (id) { setThreadId(id); setQ(""); } else setQ(v); // pasting a thread link or id filters by that thread
  };
  const accName = slot => accounts.find(a => a.slot === slot)?.name || "";
  const shown = new Set(items.map(i => i.url));
  const pickedShown = [...picked].filter(u => shown.has(u));
  const toggle = (url, e) => {
    const next = new Set(picked);
    if (e?.shiftKey && lastPick && shown.has(lastPick)) { // Shift+click: everything between the last click and this one
      const urls = items.map(i => i.url), a = urls.indexOf(lastPick), b = urls.indexOf(url);
      const on = !picked.has(url);
      urls.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(u => on ? next.add(u) : next.delete(u));
    } else if (next.has(url)) next.delete(url); else next.add(url);
    setPicked(next); setLastPick(url);
  };
  const stopPicking = () => { setPicking(false); setPicked(new Set()); setLastPick(null); };
  const deletePicked = async () => {
    const urls = pickedShown;
    if (!urls.length) return;
    if (!confirm(`Remove ${urls.length} image${urls.length === 1 ? "" : "s"} from your image library?\n\nThreads that already use them aren't changed, and the images stay online.`)) return;
    stopPicking();
    await st().hideLibraryImages(urls);
  };
  const action = selected?.type === "image" ? "Click to replace the selected image"
    : selected?.type === "gallery" ? "Click to add to the selected gallery"
    : selected?.type === "spoiler" ? "Click to add inside the selected spoiler"
    : selected?.type === "service" ? "Click to set the selected service's image"
    : "Click to add after the selected section, or drag onto the post";

  return (
    <>
      <input className="inp" placeholder="Search, or paste a thread link / ID…" style={{ marginBottom: 8 }} value={q} onChange={e => onSearch(e.target.value)} aria-label="Search images, or paste a thread link or ID" />
      <div className="f-inline lib-thread" style={{ marginBottom: 6 }}>
        <select className="inp" value={threadId} onChange={e => setThreadId(e.target.value)} aria-label="Show images from one thread">
          <option value="">All threads</option>
          {acc.currentLibId && <option value={acc.currentLibId}>Open thread · {acc.currentLibId}</option>}
          {threadOpts.filter(([id]) => id !== acc.currentLibId).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
        {threadId && <button className="btn btn-xs" title="Show images from all threads" onClick={() => setThreadId("")}>✕</button>}
      </div>
      <div className="seg" style={{ marginBottom: 6 }}>
        {[["account", acc.name], ["all", "All accounts"]].map(([k, l]) => <button key={k} className={scope === k ? "on" : ""} onClick={() => setScope(k)}>{l}</button>)}
      </div>
      <div className="seg" style={{ marginBottom: 8 }}>
        {[["all", "All"], ["graphic", "AI graphics"], ["upload", "Uploads & used"]].map(([k, l]) => <button key={k} className={type === k ? "on" : ""} onClick={() => setType(k)}>{l}</button>)}
      </div>
      <div className="hint" style={{ marginBottom: 8, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <span>{picking ? "Click images to select them. Shift+click selects a range." : action + "."}</span>
        <span style={{ display: "flex", gap: 4, flex: "none" }}>
          {items.length > 0 && <button className={"btn btn-xs" + (picking ? " btn-accent" : "")} aria-pressed={picking} title="Select several images to delete" onClick={() => picking ? stopPicking() : setPicking(true)}>{picking ? "Done" : "☑ Select"}</button>}
          <button className="btn btn-xs btn-ghost" title="Reload from the database" onClick={() => st().loadImageLibrary(true)}>{lib.loading ? "…" : "↻"}</button>
        </span>
      </div>
      {picking && (
        <div className="lib-pickbar" role="toolbar" aria-label="Selected images">
          <span><b>{pickedShown.length}</b> selected</span>
          <button className="btn btn-xs" onClick={() => { setPicked(new Set([...picked, ...items.map(i => i.url)])); }}>Select all shown ({items.length})</button>
          {pickedShown.length > 0 && <button className="btn btn-xs" onClick={() => setPicked(new Set())}>Clear</button>}
          <button className="btn btn-xs btn-danger" disabled={!pickedShown.length} onClick={deletePicked}>🗑 Delete{pickedShown.length ? ` (${pickedShown.length})` : ""}</button>
        </div>
      )}
      {lib.error && <div className="notice warn" style={{ fontSize: 11.5 }}>Couldn't load images from the database ({lib.error}). Showing images from your saved threads.</div>}
      {!items.length && !lib.loading && <div className="hint">{all.length ? "No images match this filter." : "No saved images yet. Images get a permanent link when you Save a thread or generate graphics, and then show up here."}</div>}
      <div className="lib-grid">
        {items.map(it => (
          <div key={it.url} className={"lib-tile" + (picking ? " picking" : "") + (picking && picked.has(it.url) ? " picked" : "")} draggable={!picking}
            role={picking ? "checkbox" : undefined} aria-checked={picking ? picked.has(it.url) : undefined} tabIndex={picking ? 0 : undefined}
            onKeyDown={picking ? e => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); toggle(it.url, e); } } : undefined}
            title={[it.graphic ? `${it.graphic} graphic` : it.kind === "upload" ? "Upload" : "Image", accName(it.accountSlot), ...it.from, it.id ? `ID ${it.id}` : ""].filter(Boolean).join(" · ")}
            onClick={e => picking ? toggle(it.url, e) : st().useLibraryImage(it.url)}
            onDragStart={e => { dnd.data = { kind: "lib", block: createBlockData("image", { url: it.url }) }; e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", it.url); }}
            onDragEnd={() => { dnd.data = null; clearDropMarkers(); }}>
            <img src={it.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.closest(".lib-tile").classList.add("broken"); }} />
            {picking && <span className="lib-check" aria-hidden="true">{picked.has(it.url) ? "✓" : ""}</span>}
            {!picking && <div className="lib-meta">
              <span>{it.graphic || (it.kind === "upload" ? "upload" : "image")}</span>
              <span className="lib-acts">
                {it.id && <button title={`Copy image ID ${it.id}`} onClick={e => { e.stopPropagation(); navigator.clipboard.writeText(String(it.id)).then(() => st().toast("Image ID copied")); }}>#</button>}
                <button title="Copy link" onClick={e => { e.stopPropagation(); navigator.clipboard.writeText(it.url).then(() => st().toast("Image link copied")); }}>⧉</button>
                <button className="lib-del" title="Remove from the image library" aria-label="Remove from the image library"
                  onClick={e => {
                    e.stopPropagation();
                    if (confirm("Remove this image from your image library?\n\nThreads that already use it aren't changed, and the image stays online.")) st().hideLibraryImage(it.url);
                  }}>🗑</button>
              </span>
            </div>}
          </div>
        ))}
      </div>
      {items.length > 0 && <div className="hint" style={{ marginTop: 8 }}>{items.length} image{items.length === 1 ? "" : "s"}{threadId ? " in this thread" : ""}</div>}
    </>
  );
}
