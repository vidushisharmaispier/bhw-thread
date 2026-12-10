import InlineBlock, { canInline, lastClick } from "./InlineEdit.jsx";
import { bbcodeToBlocks } from "../lib/bbimport.js";
import React, { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useStore, activeAcc } from "../store.js";
import { BLOCK_LABEL, compileBlock, makeCtx, renderBBCode, escapeHtml, readAndCompressImage, createBlockData } from "../lib/core.js";
import { dnd, hasFiles, clearDropMarkers } from "../lib/dnd.js";
import { UserCell, today } from "./PostChrome.jsx";
import { RegenTitle, GenReport } from "./AiTools.jsx";
import ViewControls, { ViewFrame } from "./ViewControls.jsx";
import { useMedia, RIGHT_DRAWER_Q, LEFT_DRAWER_Q } from "../lib/useMedia.js";
import { EmojiButton } from "./Pickers.jsx";

function blockHTML(b, ctxAcc) {
  if (b.type === "spacer") return `<div style="height:${(Number(b.lines) || 1) * 1.5}em;display:flex;align-items:center;justify-content:center;"><span class="hint" style="opacity:.55;font-size:10.5px;">↕ spacing · ${b.lines} line(s)</span></div>`;
  const bb = compileBlock(b, makeCtx(ctxAcc, true)).replace(/​/g, "");
  if (!bb.trim()) return `<div class="blk-empty-note">${escapeHtml(BLOCK_LABEL[b.type])}: empty (won't be exported)</div>`;
  return renderBBCode(bb);
}

const imageFiles = e => [...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith("image/"));

// Insert dropped image files as Image blocks (3+ files become a Gallery)
async function addImageBlocks(files, at) {
  const st = useStore.getState();
  const blocks = [];
  if (files.length >= 3) {
    const g = createBlockData("gallery", { items: [] });
    for (const f of files) g.items.push({ localData: await readAndCompressImage(f), url: "", attachId: "", useAttach: false, caption: "" });
    blocks.push(g);
  } else {
    for (const f of files) blocks.push(createBlockData("image", { localData: await readAndCompressImage(f) }));
  }
  st.doc((acc, s) => { acc.blocks.splice(at ?? acc.blocks.length, 0, ...blocks); s.selectedId = blocks[blocks.length - 1].id; });
  st.toast(`Added ${files.length} image(s). Add a hosted link before posting`);
}

function handleDrop(at) {
  const d = dnd.data; dnd.data = null;
  if (!d) return;
  const st = useStore.getState();
  if (d.kind === "new") st.addBlock(d.type, at);
  else if (d.kind === "move") st.moveBlockTo(d.id, at);
  else if (d.kind === "lib") st.insertBlocks([d.block], at);
}

const BlockNode = memo(function BlockNode({ b: saved, index, count, selected, ctxAcc }) {
  // while you hover a font in the side panel, show this section in it (not saved)
  const previewFont = useStore(s => s.fontPreview?.id === saved.id ? s.fontPreview.font : undefined);
  const b = useMemo(() => previewFont === undefined ? saved : { ...saved, font: previewFont }, [saved, previewFont]);
  const st = useStore.getState;
  const nodeRef = useRef(null);
  const [drop, setDrop] = useState(null);
  const [handle, setHandle] = useState(null);
  const html = useMemo(() => blockHTML(b, ctxAcc), [b, ctxAcc]);
  const inlineAll = useStore(s => s.inlineAll);
  const [rawEdit, setRawEdit] = useState(false); // custom BBCode that can't be split: edit the code in place
  const editing = (canInline(b) || (b.type === "custom" && rawEdit && selected)) && (selected || inlineAll);

  // corner handle for resizing the selected image
  useLayoutEffect(() => {
    if (!selected || b.type !== "image") { setHandle(null); return; }
    const node = nodeRef.current;
    const img = node?.querySelector(".blk-content img");
    if (!img) { setHandle(null); return; }
    const place = () => {
      const nr = node.getBoundingClientRect(), ir = img.getBoundingClientRect(), z = scaleOf(node);
      setHandle({ left: (ir.right - nr.left) / z - 8, top: (ir.bottom - nr.top) / z - 8 });
    };
    if (img.complete) place(); else img.addEventListener("load", place, { once: true });
  }, [selected, b, html]);

  const startResize = e => {
    e.preventDefault(); e.stopPropagation();
    const node = nodeRef.current;
    const img = node.querySelector(".blk-content img");
    if (!img) return;
    node.setAttribute("draggable", "false");
    const z = scaleOf(node); // the post may be zoomed: work in the post's own pixels
    const startX = e.clientX, startW = img.offsetWidth;
    const maxW = node.querySelector(".blk-content").offsetWidth;
    const badge = document.getElementById("resize-badge");
    const move = ev => {
      const w = Math.round(Math.max(60, Math.min(maxW, startW + (ev.clientX - startX) / z * (b.align === "CENTER" ? 2 : 1))));
      img.style.width = w + "px";
      badge.style.display = "block"; badge.style.left = ev.clientX + 14 + "px"; badge.style.top = ev.clientY + 14 + "px"; badge.textContent = `${w}px`;
      const nr = node.getBoundingClientRect(), ir = img.getBoundingClientRect();
      setHandle({ left: (ir.right - nr.left) / z - 8, top: (ir.bottom - nr.top) / z - 8 });
    };
    const up = () => {
      document.removeEventListener("mousemove", move); document.removeEventListener("mouseup", up);
      // the click that ends the drag would otherwise land on the canvas and deselect the image
      const eat = ev => { ev.stopPropagation(); ev.preventDefault(); };
      window.addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", eat, { capture: true }), 0);
      badge.style.display = "none";
      node.setAttribute("draggable", "true");
      const w = Math.round(img.offsetWidth);
      st().updateBlock(b.id, d => { d.width = w >= maxW - 4 ? "full" : String(w); }, false);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };

  const onDrop = async e => {
    e.preventDefault(); e.stopPropagation();
    const at = drop === "after" ? index + 1 : index;
    setDrop(null); clearDropMarkers();
    if (hasFiles(e)) {
      const files = imageFiles(e);
      if (!files.length) return;
      if (b.type === "image") {
        const data = await readAndCompressImage(files[0]);
        st().updateBlock(b.id, d => { d.localData = data; d.url = ""; }, false);
        if (files.length > 1) await addImageBlocks(files.slice(1), index + 1);
      } else if (b.type === "gallery" || b.type === "spoiler") {
        const items = [];
        for (const f of files) items.push({ localData: await readAndCompressImage(f), url: "", attachId: "", useAttach: false, caption: "" });
        st().updateBlock(b.id, d => { (d.items = d.items || []).push(...items); }, false);
        if (b.type === "spoiler") st().toast(`Added ${items.length} image${items.length === 1 ? "" : "s"} inside the spoiler`);
      } else if (b.type === "service") {
        const data = await readAndCompressImage(files[0]);
        st().updateBlock(b.id, d => { d.image.localData = data; d.image.url = ""; }, false);
      } else await addImageBlocks(files, at);
      return;
    }
    if (b.type === "spoiler" && dnd.data?.kind === "lib" && dnd.data.block?.type === "image") {
      const url = dnd.data.block.url; dnd.data = null;
      st().updateBlock(b.id, d => { (d.items = d.items || []).push({ localData: "", url, attachId: "", useAttach: false, caption: "" }); }, false);
      st().toast("Added inside the spoiler");
      return;
    }
    handleDrop(at);
  };

  return (
    <div ref={nodeRef} className={"blk" + (selected ? " selected" : "") + (drop ? " drop-" + drop : "")} data-id={b.id} draggable={!editing}
      onClick={e => { if (e.target.closest("a")) e.preventDefault(); if (e.target.closest(".blk-tools")) return; e.stopPropagation(); if (!selected) { lastClick.x = e.clientX; lastClick.y = e.clientY; lastClick.t = Date.now(); st().select(b.id); } }}
      onDoubleClick={e => {
        if (b.type === "custom" && !rawEdit) {
          // raw BBCode -> normal editable sections, ready to type in (cursor where you double-clicked)
          e.preventDefault();
          lastClick.x = e.clientX; lastClick.y = e.clientY; lastClick.t = Date.now();
          const parts = bbcodeToBlocks(b.bbcode);
          if (parts.length && !(parts.length === 1 && parts[0].type === "custom")) {
            // remember the words under the mouse, so the cursor lands there after the split
            const r = document.caretRangeFromPoint?.(e.clientX, e.clientY);
            const node = r?.startContainer?.nodeType === 3 ? r.startContainer : null;
            const full = node ? node.nodeValue : "";
            const at = node ? r.startOffset : 0;
            const from = Math.max(0, at - 12);
            const snippet = full.slice(from, Math.min(full.length, at + 12));
            st().importBBCode(b.bbcode, { replaceId: b.id });
            const acc = activeAcc(useStore.getState());
            const target = snippet.trim().length >= 3 && acc.blocks.find(x => parts.length && JSON.stringify(x).includes(snippet.trim()));
            if (target) { lastClick.snippet = snippet; lastClick.offset = at - from; lastClick.t = Date.now(); st().select(target.id); }
          }
          else { st().select(b.id); setRawEdit(true); }
          return;
        }
        if (editing) return; e.preventDefault(); const f = document.querySelector(".right-body [data-primary]"); if (f) { f.focus(); f.select?.(); } }}
      onDragStart={e => { if (e.target !== nodeRef.current) return; dnd.data = { kind: "move", id: b.id }; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", b.id); nodeRef.current.classList.add("dragging"); }}
      onDragEnd={() => { nodeRef.current?.classList.remove("dragging"); dnd.data = null; setDrop(null); clearDropMarkers(); }}
      onDragOver={e => {
        const files = hasFiles(e);
        if (!dnd.data && !files) return;
        e.preventDefault(); e.stopPropagation();
        if (files && ["image", "gallery", "service"].includes(b.type)) { setDrop(null); return; }
        // image files or a library image dropped on a spoiler go inside it
        if (b.type === "spoiler" && (files || (dnd.data?.kind === "lib" && dnd.data.block?.type === "image"))) { if (drop !== "inside") setDrop("inside"); return; }
        const r = nodeRef.current.getBoundingClientRect();
        setDrop(e.clientY < r.top + r.height / 2 ? "before" : "after");
      }}
      onDragLeave={e => { if (!nodeRef.current.contains(e.relatedTarget)) setDrop(null); }}
      onDrop={onDrop}>
      <div className="blk-tag" title="Drag to move">⠿ {BLOCK_LABEL[b.type]}{b.type === "custom" && !editing ? " · double-click to edit" : ""}</div>
      <div className="blk-tools">
        <button title="Move up (Alt+↑)" disabled={index === 0} onClick={e => { e.stopPropagation(); st().moveBlock(b.id, -1); }}>↑</button>
        <button title="Move down (Alt+↓)" disabled={index === count - 1} onClick={e => { e.stopPropagation(); st().moveBlock(b.id, 1); }}>↓</button>
        <button title="Duplicate (Ctrl+D)" onClick={e => { e.stopPropagation(); st().duplicateBlock(b.id); }}>⧉</button>
        <button className="del" title="Delete (Del)" onClick={e => { e.stopPropagation(); st().deleteBlock(b.id); }}>✕</button>
      </div>
      {editing
        ? <div className="blk-content blk-editing" onDragStart={e => { e.preventDefault(); e.stopPropagation(); }}><InlineBlock b={b} acc={ctxAcc} focus={selected} /></div>
        : <div className="blk-content" dangerouslySetInnerHTML={{ __html: html }} />}
      {handle && <div className="img-resize-handle" title="Drag to resize" style={{ display: "block", left: handle.left, top: handle.top }} onMouseDown={startResize} />}
    </div>
  );
});

// how much the post is zoomed on screen (1 = 100%)
function scaleOf(el) {
  const w = el.offsetWidth;
  return w ? el.getBoundingClientRect().width / w || 1 : 1;
}

export default function Canvas() {
  const acc = useStore(activeAcc);
  const selectedId = useStore(s => s.selectedId);
  const previewTheme = useStore(s => s.data.previewTheme);
  const inlineAll = useStore(s => s.inlineAll);
  const st = useStore.getState;
  const [endOver, setEndOver] = useState(false);
  const [fileOver, setFileOver] = useState(false);
  const scrollRef = useRef(null);
  const panels = useStore(s => s.panels);
  const drawer = useStore(s => s.drawer);
  const rightNarrow = useMedia(RIGHT_DRAWER_Q);
  const leftNarrow = useMedia(LEFT_DRAWER_Q);
  const leftShown = leftNarrow ? drawer === "left" : panels.left;
  const rightShown = rightNarrow ? drawer === "right" : panels.right;
  const togglePanel = side => (side === "left" ? leftNarrow : rightNarrow)
    ? st().setDrawer(drawer === side ? null : side)
    : st().togglePanel(side);
  const ctxAcc = useMemo(() => ({ name: acc.name, theme: acc.theme, style: acc.style }), [acc.name, acc.theme, acc.style]);
  const manual = acc.manualBBCode !== null && acc.manualBBCode !== undefined;

  const dropAtEnd = async e => {
    e.preventDefault(); e.stopPropagation();
    setEndOver(false); setFileOver(false); clearDropMarkers();
    if (hasFiles(e)) { const files = imageFiles(e); if (files.length) await addImageBlocks(files, acc.blocks.length); return; }
    handleDrop(acc.blocks.length);
  };

  return (
    <section className="canvas-pane">
      <div className="canvas-head">
        <button className={"btn btn-sm btn-ghost panel-tog" + (leftShown ? " on" : "")} aria-pressed={leftShown} title={leftShown ? "Hide the Add / Images / Saved threads panel" : "Show the Add / Images / Saved threads panel"} onClick={() => togglePanel("left")}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="13" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><rect x="3.3" y="4.3" width="4.7" height="11.4" rx="1" fill="currentColor" opacity={leftShown ? 0.85 : 0.25} /></svg>
        </button>
        <input className="title-input" placeholder="Thread title" value={acc.threadTitle || ""} onChange={e => st().setThreadTitle(e.target.value)} />
        <RegenTitle />
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span className="hint ch-count">{acc.blocks.length ? `${acc.blocks.length} section${acc.blocks.length === 1 ? "" : "s"}` : ""}</span>
          <button className={"btn btn-sm" + (inlineAll ? " btn-accent" : "")} title="Edit every section right on the post (no clicking section by section)" onClick={() => st().toggleInlineAll()}>✎<span className="ch-lbl"> {inlineAll ? "Editing all" : "Edit all"}</span></button>
          <EmojiButton className="head-emoji" title="Insert an emoji or symbol where you're typing (post, side panel or BBCode)" />
          <ViewControls scrollRef={scrollRef} compact />
          <button className="btn btn-sm btn-ghost" title={previewTheme === "light" ? "Preview in dark mode" : "Preview in light mode"} onClick={() => st().togglePreviewTheme()}>{previewTheme === "light" ? "🌙" : "☀️"}</button>
          <button className="btn btn-sm" onClick={() => { if (!acc.blocks.length || confirm("Start a new blank thread? Save the current one first if you want to keep it.")) st().newThread(); }} title="Start a new blank thread">＋<span className="ch-lbl"> New thread</span></button>
          <button className={"btn btn-sm btn-ghost panel-tog" + (rightShown ? " on" : "")} aria-pressed={rightShown} title={rightShown ? "Hide the settings panel" : "Show the settings panel"} onClick={() => togglePanel("right")}>
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><rect x="2.5" y="3.5" width="15" height="13" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><rect x="12" y="4.3" width="4.7" height="11.4" rx="1" fill="currentColor" opacity={rightShown ? 0.85 : 0.25} /></svg>
          </button>
        </div>
      </div>
      {manual && (
        <div className="manual-banner visible">
          <span>📝 Manual BBCode edits are active. Exports use your edited BBCode, not the sections below.</span>
          <span style={{ display: "flex", gap: 6 }}>
            <button className="btn btn-sm btn-accent" onClick={() => { if (confirm("Turn your edited BBCode into editable sections? (Ctrl+Z to undo)")) st().importBBCode(acc.manualBBCode, "replace"); }}>✎ Make it editable</button>
            <button className="btn btn-sm" onClick={() => st().openModal("export")}>Open edited BBCode</button>
            <button className="btn btn-sm" onClick={() => { st().setManual(null); st().toast("Manual edits discarded"); }}>Discard manual edits</button>
          </span>
        </div>
      )}
      <div ref={scrollRef} className={"canvas-scroll" + (fileOver ? " file-over" : "")}
        onDragOver={e => { if (dnd.data || hasFiles(e)) { e.preventDefault(); if (hasFiles(e)) setFileOver(true); } }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget)) setFileOver(false); }}
        onDrop={dropAtEnd}
        onClick={e => { if (!e.target.closest(".blk") && !e.target.closest("button") && selectedId) st().select(null); }}>
        <GenReport />
        <ViewFrame scrollRef={scrollRef}>
        <article className="bhw-post-card">
          <UserCell acc={acc} />
          <div className="bhw-content-cell">
            <div className="bhw-meta"><span>{today()}</span><span>#1</span></div>
            {acc.blocks.length ? (
              <div className="bbWrapper">
                {acc.blocks.map((b, i) => <BlockNode key={b.id} b={b} index={i} count={acc.blocks.length} selected={b.id === selectedId} ctxAcc={ctxAcc} />)}
              </div>
            ) : (
              <div className="empty-state">
                <h3>Start your {acc.name} thread</h3>
                <p>Generate a full thread from your service details, start from a saved thread, or add elements from the left.</p>
                <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                  <button className="btn btn-accent" onClick={() => st().openModal("ai")}>✨ Generate with AI</button>
                  <button className="btn" onClick={() => st().setLeftTab("library")}>📚 Use a saved thread</button>
                  <button className="btn" onClick={() => st().openModal("import")}>📋 Paste BBCode</button>
                  <button className="btn" onClick={() => st().addBlock("heading")}>＋ Add a heading</button>
                </div>
              </div>
            )}
            <div className={"drop-zone-end" + (endOver ? " over" : "")}
              onDragOver={e => { if (dnd.data || hasFiles(e)) { e.preventDefault(); e.stopPropagation(); setEndOver(true); } }}
              onDragLeave={() => setEndOver(false)}
              onDrop={dropAtEnd}>Drop an element or image here to add it at the end</div>
          </div>
        </article>
        </ViewFrame>
      </div>
      <div className="resize-badge" id="resize-badge" />
    </section>
  );
}
