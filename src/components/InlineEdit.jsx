import React, { useEffect, useRef } from "react";
import { useStore } from "../store.js";
import { resolveColor, XF_SIZES } from "../lib/core.js";
import RichText from "./RichText.jsx";
import { canEditVisually } from "../lib/richtext.js";

// A plain text field drawn in place on the post (no formatting): headline, subtitle, button label…
export function InlinePlain({ value, onChange, style, placeholder, upper }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current && ref.current.innerText !== (value || "")) ref.current.innerText = value || ""; }, [value]);
  return <div ref={ref} className="inline-plain" contentEditable="plaintext-only" suppressContentEditableWarning spellCheck data-ph={placeholder || ""}
    style={{ ...style, textTransform: upper ? "uppercase" : undefined }}
    onClick={e => e.stopPropagation()}
    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
    onInput={e => onChange(e.currentTarget.innerText.replace(/\n/g, " "))} />;
}

// where the user clicked to start editing, so the cursor lands there (not at the end)
export const lastClick = { x: 0, y: 0, t: 0 };
function useCaretFromClick(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el || Date.now() - lastClick.t > 800 || !document.caretRangeFromPoint) return;
    const r = document.caretRangeFromPoint(lastClick.x, lastClick.y);
    if (!r || !el.contains(r.startContainer)) return;
    let host = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
    host = host?.closest("[contenteditable]");
    if (!host) return;
    host.focus();
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }, []); // eslint-disable-line
}

const TEXT_TYPES = new Set(["paragraph", "quote", "highlight", "heading", "cta"]);

// Can this section be edited in place on the post?
export function canInline(b) {
  if (!TEXT_TYPES.has(b.type)) return false;
  if (b.type === "paragraph" || b.type === "quote") return canEditVisually(b.text);
  if (b.type === "highlight") return canEditVisually(b.text);
  return true;
}

// The section drawn as editable text, styled like the post
export default function InlineBlock({ b, acc }) {
  const wrap = useRef(null);
  useCaretFromClick(wrap);
  return <div ref={wrap}><InlineFields b={b} acc={acc} /></div>;
}

function InlineFields({ b, acc }) {
  const st = useStore.getState;
  const t = acc.theme, s = acc.style || {};
  const set = k => v => st().updateBlock(b.id, d => { d[k] = v; });
  const px = n => (XF_SIZES[String(n)] || "15px");
  const bodyFont = s.bodyFont || "Verdana", headFont = b.font || s.headingFont || "Georgia";

  if (b.type === "paragraph") {
    const color = resolveColor(b.color, t);
    return <RichText inline autoFocus value={b.text} onChange={set("text")} theme={t}
      editorStyle={{ fontFamily: b.font || bodyFont, fontSize: px(b.size || s.bodySize || "4"), color: color || undefined, textAlign: (b.align || "LEFT").toLowerCase(), fontWeight: b.bold ? 700 : undefined, fontStyle: b.italic ? "italic" : undefined }} />;
  }
  if (b.type === "quote") {
    return <div className="inline-quote">
      <RichText inline autoFocus value={b.text} onChange={set("text")} theme={t}
        editorStyle={{ fontFamily: headFont, fontSize: px("4"), fontStyle: "italic", textAlign: b.align === "CENTER" ? "center" : "left" }} />
      <InlinePlain value={b.author} onChange={set("author")} placeholder="Author (optional)" style={{ fontSize: 12, opacity: .7, marginTop: 4 }} />
    </div>;
  }
  if (b.type === "highlight") {
    return <div className="inline-box" style={{ borderColor: t.primary }}>
      <InlinePlain value={b.title} onChange={set("title")} placeholder="Title (optional)" upper style={{ fontWeight: 700, color: t.primary, marginBottom: 4 }} />
      <RichText inline autoFocus value={b.text} onChange={set("text")} theme={t} editorStyle={{ fontFamily: bodyFont, fontSize: px("3") }} />
    </div>;
  }
  if (b.type === "heading") {
    const al = (b.align || "CENTER").toLowerCase();
    const color = resolveColor(b.color, t) || t.primary;
    return <div style={{ textAlign: al }}>
      <InlinePlain value={b.kicker} onChange={set("kicker")} placeholder="SMALL LABEL (optional)" upper style={{ fontFamily: "Courier New, monospace", fontSize: 10, color: "#94A3B8", letterSpacing: 1 }} />
      <InlinePlain value={b.title} onChange={set("title")} placeholder="Headline" style={{ fontFamily: headFont, fontSize: px(b.size || "7"), fontWeight: 700, color, lineHeight: 1.2 }} />
      <InlinePlain value={b.subtitle} onChange={set("subtitle")} placeholder="Subtitle (optional)" style={{ fontFamily: headFont, fontSize: px("4"), fontStyle: "italic", color: t.secondary }} />
    </div>;
  }
  if (b.type === "cta") {
    return <div style={{ textAlign: "center" }}>
      <InlinePlain value={b.label} onChange={set("label")} placeholder="BUTTON TEXT" upper style={{ fontFamily: "Courier New, monospace", fontSize: px("5"), fontWeight: 700, color: t.primary, display: "inline-block", minWidth: 120, border: `2px dashed ${t.primary}`, padding: "4px 14px", borderRadius: 6 }} />
      <InlinePlain value={b.subtext} onChange={set("subtext")} placeholder="Small text under the button (optional)" style={{ fontSize: 11, color: "#94A3B8", marginTop: 4 }} />
    </div>;
  }
  return null;
}
