import React from "react";
import { useStore } from "../store.js";
import { XF_FONTS } from "../lib/core.js";
import { FontPicker } from "./Pickers.jsx";

// Heading styles: font (hover to preview), H1–H4 size, bold / italic / underline / all caps.
// Used in the side panel and in the small toolbar on the heading itself.
export const LEVELS = [["H1", "7"], ["H2", "6"], ["H3", "5"], ["H4", "4"]];
const keep = e => e.preventDefault(); // clicking a button doesn't move your cursor out of the heading

export default function HeadingStyle({ b, def, compact = false }) {
  const st = useStore.getState;
  const up = fn => st().updateBlock(b.id, fn, false);
  const toggle = (k, label, title, style) => (
    <button key={k} type="button" className={"hs-btn" + ((k === "bold" ? b.bold !== false : b[k]) ? " on" : "")}
      aria-pressed={k === "bold" ? b.bold !== false : !!b[k]} title={title} onMouseDown={keep}
      onClick={e => { e.stopPropagation(); up(d => { d[k] = k === "bold" ? d.bold === false : !d[k]; }); }} style={style}>{label}</button>
  );
  return (
    <div className={"hs-row" + (compact ? " hs-compact" : "")} onClick={e => e.stopPropagation()}>
      <FontPicker fonts={XF_FONTS} value={b.font || ""} defaultLabel={`Account default (${def})`} label={compact ? (b.font || def) : undefined}
        title="Font (hover to preview)"
        onPreview={f => st().setFontPreview(f === null ? null : { id: b.id, font: f })}
        onPick={f => up(d => { d.font = f; })} />
      <span className="hs-group" role="group" aria-label="Heading size">
        {LEVELS.map(([l, size]) => (
          <button key={l} type="button" className={"hs-btn" + (String(b.size || "7") === size ? " on" : "")} aria-pressed={String(b.size || "7") === size}
            title={`${l}: size ${size}`} onMouseDown={keep} onClick={e => { e.stopPropagation(); up(d => { d.size = size; }); }}>{l}</button>
        ))}
      </span>
      <span className="hs-group" role="group" aria-label="Text style">
        {toggle("bold", "B", "Bold", { fontWeight: 800 })}
        {toggle("italic", "I", "Italic", { fontStyle: "italic", fontFamily: "Georgia, serif" })}
        {toggle("underline", "U", "Underline", { textDecoration: "underline" })}
        {toggle("upper", "AA", "ALL CAPITALS (the exported text is in capitals)", { fontSize: 10.5, letterSpacing: ".04em" })}
      </span>
    </div>
  );
}
