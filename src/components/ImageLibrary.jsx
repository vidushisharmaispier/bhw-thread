import React, { useEffect, useMemo, useState } from "react";
import { useStore, activeAcc } from "../store.js";
import { collectLibrary, filterLibrary } from "../lib/imageLibrary.js";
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
  useEffect(() => { st().loadImageLibrary(); }, []); // eslint-disable-line

  const all = useMemo(() => collectLibrary({ dbRows: lib.rows, library, acc }), [lib.rows, library, acc]);
  const items = filterLibrary(all, { accountSlot: acc.slot, scope, type, q });
  const accName = slot => accounts.find(a => a.slot === slot)?.name || "";
  const action = selected?.type === "image" ? "Click to replace the selected image"
    : selected?.type === "gallery" ? "Click to add to the selected gallery"
    : selected?.type === "service" ? "Click to set the selected service's image"
    : "Click to add after the selected section, or drag onto the post";

  return (
    <>
      <input className="inp" placeholder="Search images…" style={{ marginBottom: 8 }} value={q} onChange={e => setQ(e.target.value)} />
      <div className="seg" style={{ marginBottom: 6 }}>
        {[["account", acc.name], ["all", "All accounts"]].map(([k, l]) => <button key={k} className={scope === k ? "on" : ""} onClick={() => setScope(k)}>{l}</button>)}
      </div>
      <div className="seg" style={{ marginBottom: 8 }}>
        {[["all", "All"], ["graphic", "AI graphics"], ["upload", "Uploads & used"]].map(([k, l]) => <button key={k} className={type === k ? "on" : ""} onClick={() => setType(k)}>{l}</button>)}
      </div>
      <div className="hint" style={{ marginBottom: 8, display: "flex", justifyContent: "space-between", gap: 6 }}>
        <span>{action}.</span>
        <button className="btn btn-xs btn-ghost" title="Reload from the database" onClick={() => st().loadImageLibrary(true)}>{lib.loading ? "…" : "↻"}</button>
      </div>
      {lib.error && <div className="notice warn" style={{ fontSize: 11.5 }}>Couldn't load images from the database ({lib.error}). Showing images from your saved threads.</div>}
      {!items.length && !lib.loading && <div className="hint">{all.length ? "No images match this filter." : "No saved images yet. Images get a permanent link when you Save a thread or generate graphics, and then show up here."}</div>}
      <div className="lib-grid">
        {items.map(it => (
          <div key={it.url} className="lib-tile" draggable title={[it.graphic ? `${it.graphic} graphic` : it.kind === "upload" ? "Upload" : "Image", accName(it.accountSlot), ...it.from].filter(Boolean).join(" · ")}
            onClick={() => st().useLibraryImage(it.url)}
            onDragStart={e => { dnd.data = { kind: "lib", block: createBlockData("image", { url: it.url }) }; e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", it.url); }}
            onDragEnd={() => { dnd.data = null; clearDropMarkers(); }}>
            <img src={it.url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.closest(".lib-tile").classList.add("broken"); }} />
            <div className="lib-meta">
              <span>{it.graphic || (it.kind === "upload" ? "upload" : "image")}</span>
              <span className="lib-acts">
                <button title="Copy link" onClick={e => { e.stopPropagation(); navigator.clipboard.writeText(it.url).then(() => st().toast("Image link copied")); }}>⧉</button>
                <button className="lib-del" title="Remove from the image library" aria-label="Remove from the image library"
                  onClick={e => {
                    e.stopPropagation();
                    if (confirm("Remove this image from your image library?\n\nThreads that already use it aren't changed, and the image stays online.")) st().hideLibraryImage(it.url);
                  }}>🗑</button>
              </span>
            </div>
          </div>
        ))}
      </div>
      {items.length > 0 && <div className="hint" style={{ marginTop: 8 }}>{items.length} image{items.length === 1 ? "" : "s"}</div>}
    </>
  );
}
