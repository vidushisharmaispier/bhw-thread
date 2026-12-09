import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

// Crop an image: drag the box to move it, drag an edge or corner to resize it, or pick a shape.
// Returns the cropped image as a data URL (it uploads like any new image when you Save).
const SHAPES = [["Free", 0], ["Square", 1], ["16:9", 16 / 9], ["4:3", 4 / 3], ["Banner 3:1", 3], ["Original", -1]];
const MAX_OUT = 1600;
const MIN = 24; // smallest box on screen, px

// load with permission to read the pixels; some hosts need a fresh request for that
function loadForCanvas(src) {
  const attempt = url => new Promise((ok, fail) => {
    const img = new Image();
    if (!url.startsWith("data:") && !url.startsWith("blob:")) img.crossOrigin = "anonymous";
    img.onload = () => ok(img);
    img.onerror = fail;
    img.src = url;
  });
  if (src.startsWith("data:") || src.startsWith("blob:")) return attempt(src);
  return attempt(src).catch(() => attempt(src + (src.includes("?") ? "&" : "?") + "crop=" + Date.now()));
}

export default function CropTool({ src, onDone, onClose }) {
  const [img, setImg] = useState(null);
  const [err, setErr] = useState("");
  const [shape, setShape] = useState(0);
  const [box, setBox] = useState(null);   // crop box in displayed pixels
  const [view, setView] = useState(null); // displayed image size
  const stage = useRef(null), drag = useRef(null);

  useEffect(() => {
    let live = true;
    loadForCanvas(src).then(i => live && setImg(i)).catch(() => live && setErr("This image's website doesn't allow it to be edited here. Download it, upload it with ⬆ Upload, then crop it."));
    return () => { live = false; };
  }, [src]);

  // fit the image in the window
  useLayoutEffect(() => {
    if (!img) return;
    const maxW = Math.min(window.innerWidth * 0.8, 1000), maxH = window.innerHeight * 0.6;
    const r = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight, 1);
    const w = Math.round(img.naturalWidth * r), h = Math.round(img.naturalHeight * r);
    setView({ w, h, scale: img.naturalWidth / w });
    setBox({ x: Math.round(w * 0.1), y: Math.round(h * 0.1), w: Math.round(w * 0.8), h: Math.round(h * 0.8) });
  }, [img]);

  useEffect(() => {
    const k = e => { if (e.key === "Escape") onClose(); if (e.key === "Enter" && box) apply(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const ratioOf = s => (s === -1 && img ? img.naturalWidth / img.naturalHeight : s);
  const clamp = (b) => {
    let { x, y, w, h } = b;
    w = Math.max(MIN, Math.min(w, view.w)); h = Math.max(MIN, Math.min(h, view.h));
    x = Math.max(0, Math.min(x, view.w - w)); y = Math.max(0, Math.min(y, view.h - h));
    return { x, y, w, h };
  };
  const pickShape = s => {
    setShape(s);
    const r = ratioOf(s);
    if (!r || !view) return;
    // biggest box of that shape, centred on the current box
    let w = view.w, h = w / r;
    if (h > view.h) { h = view.h; w = h * r; }
    w *= 0.9; h *= 0.9;
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    setBox(clamp({ x: cx - w / 2, y: cy - h / 2, w, h }));
  };

  const start = (mode, e) => {
    e.preventDefault(); e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { mode, x: e.clientX, y: e.clientY, box: { ...box } };
  };
  const move = e => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y, b = d.box;
    if (d.mode === "move") { setBox(clamp({ ...b, x: b.x + dx, y: b.y + dy })); return; }
    let { x, y, w, h } = b;
    if (d.mode.includes("e")) w = b.w + dx;
    if (d.mode.includes("s")) h = b.h + dy;
    if (d.mode.includes("w")) { w = b.w - dx; x = b.x + dx; }
    if (d.mode.includes("n")) { h = b.h - dy; y = b.y + dy; }
    const r = ratioOf(shape);
    if (r) { // keep the shape: follow the bigger change
      if (d.mode === "n" || d.mode === "s") w = h * r; else h = w / r;
      if (d.mode.includes("n")) y = b.y + b.h - h;
      if (d.mode.includes("w")) x = b.x + b.w - w;
    }
    // stay inside the picture
    if (x < 0) { w += x; x = 0; if (r) h = w / r; }
    if (y < 0) { h += y; y = 0; if (r) w = h * r; }
    if (x + w > view.w) { w = view.w - x; if (r) h = w / r; }
    if (y + h > view.h) { h = view.h - y; if (r) w = h * r; }
    if (w < MIN || h < MIN) return;
    setBox({ x, y, w, h });
  };
  const end = () => { drag.current = null; };

  const out = box && view ? (() => {
    let w = Math.round(box.w * view.scale), h = Math.round(box.h * view.scale);
    const r = Math.min(1, MAX_OUT / Math.max(w, h));
    return { w: Math.round(w * r), h: Math.round(h * r) };
  })() : null;

  const apply = () => {
    if (!img || !box) return;
    const c = document.createElement("canvas");
    c.width = out.w; c.height = out.h;
    const s = view.scale;
    c.getContext("2d").drawImage(img, box.x * s, box.y * s, box.w * s, box.h * s, 0, 0, out.w, out.h);
    let data;
    try {
      data = c.toDataURL("image/webp", 0.92);
      if (!data.startsWith("data:image/webp")) data = c.toDataURL("image/png");
    } catch {
      setErr("This image's website doesn't allow it to be edited here. Download it, upload it with ⬆ Upload, then crop it.");
      return;
    }
    onDone(data);
  };

  const H = ["n", "s", "e", "w", "ne", "nw", "se", "sw"];
  return createPortal(
    <div className="crop-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="crop-box" role="dialog" aria-label="Crop image">
        <div className="crop-head">
          <b>✂ Crop image</b>
          <div className="seg crop-shapes" role="group" aria-label="Shape">
            {SHAPES.map(([l, v]) => <button key={l} type="button" className={shape === v ? "on" : ""} aria-pressed={shape === v} onClick={() => pickShape(v)} disabled={!box}>{l}</button>)}
          </div>
        </div>
        {err ? <div className="crop-err" role="alert">{err}</div>
          : !view ? <div className="crop-load">Loading image…</div>
          : <div className="crop-stage" ref={stage} style={{ width: view.w, height: view.h }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
              <img src={img.src} alt="" draggable="false" style={{ width: view.w, height: view.h }} />
              <div className="crop-sel" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} onPointerDown={e => start("move", e)}>
                <span className="crop-grid" aria-hidden="true" />
                {H.map(h => <span key={h} className={"crop-h crop-" + h} onPointerDown={e => start(h, e)} />)}
              </div>
            </div>}
        <div className="crop-foot">
          <span className="hint">{out ? `Result: ${out.w} × ${out.h} px · drag the box, or its edges and corners` : ""}</span>
          <span style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn-sm btn-accent" onClick={apply} disabled={!box || !!err}>Apply crop</button>
          </span>
        </div>
      </div>
    </div>,
    document.body
  );
}
