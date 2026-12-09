import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { EMOJI_GROUPS, COLOR_GROUPS } from "../lib/palette.js";
import { joypixelsUrl } from "../lib/core.js";

// ---- remember the last place you were typing (a text box or an editable line), so a picker can insert there
const last = { el: null, range: null };
function isTextField(el) {
  return el && (el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && /^(text|search|url|)$/i.test(el.type || "")));
}
if (typeof document !== "undefined" && !window.__bhwCaretTracker) {
  window.__bhwCaretTracker = true;
  document.addEventListener("selectionchange", () => {
    const a = document.activeElement;
    if (isTextField(a)) { last.el = a; last.range = null; return; }
    const sel = window.getSelection();
    if (!sel?.rangeCount) return;
    let n = sel.anchorNode;
    while (n && !(n.nodeType === 1 && n.isContentEditable && (n.parentElement == null || !n.parentElement.isContentEditable))) n = n.parentNode;
    if (n) { last.el = n; last.range = sel.getRangeAt(0).cloneRange(); }
  });
}

// A cursor that sits just after a formatted piece of text (e.g. right after [SIZE=7]big text[/SIZE]) is moved
// inside it, so what you insert gets the same size and colour instead of the plain default.
export function snapIntoText(range) {
  if (!range?.collapsed) return range;
  const c = range.startContainer, o = range.startOffset;
  if (c.nodeType !== 1 || o === 0) return range;
  let prev = c.childNodes[o - 1];
  while (prev && prev.nodeType === 1 && prev.tagName !== "BR" && prev.lastChild) prev = prev.lastChild;
  if (prev?.nodeType !== 3) return range;
  const r = document.createRange(); r.setStart(prev, prev.length); r.collapse(true);
  return r;
}

// put text at the cursor of the last text box / editable line; returns false when there's nowhere to put it
export function insertAtCaret(text) {
  const el = last.el;
  if (!el || !document.contains(el)) return false;
  if (isTextField(el)) {
    el.focus();
    const s = el.selectionStart ?? el.value.length, e = el.selectionEnd ?? s;
    el.setRangeText(text, s, e, "end");
    el.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
  el.focus();
  const sel = window.getSelection();
  const r = sel.rangeCount && el.contains(sel.anchorNode) ? sel.getRangeAt(0) : (last.range && el.contains(last.range.startContainer) ? last.range : null);
  if (r) { sel.removeAllRanges(); sel.addRange(snapIntoText(r)); }
  document.execCommand("insertText", false, text);
  return true;
}

// A small floating panel next to its button. It's drawn on top of the whole page (not inside the side panel
// or the zoomed post), placed under the button, and kept fully on screen. Closes on outside click or Esc.
export function usePopover(width, maxHeight, onClose) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const wrap = useRef(null), pop = useRef(null);
  const place = () => {
    const btn = wrap.current?.getBoundingClientRect();
    if (!btn) return;
    const vw = window.innerWidth, vh = window.innerHeight, m = 8;
    const left = Math.min(Math.max(m, btn.left), vw - width - m);
    const below = vh - btn.bottom - m - 6, above = btn.top - m - 6;
    const up = below < Math.min(maxHeight, 220) && above > below;
    const h = Math.min(maxHeight, up ? above : below);
    setPos(up ? { left, bottom: vh - btn.top + 6, maxHeight: h } : { left, top: btn.bottom + 6, maxHeight: h });
  };
  useLayoutEffect(() => { if (open) place(); }, [open]); // eslint-disable-line
  useEffect(() => {
    if (!open) return;
    const off = e => { if (!wrap.current?.contains(e.target) && !pop.current?.contains(e.target)) setOpen(false); };
    const esc = e => { if (e.key === "Escape") setOpen(false); };
    const closing = () => onClose?.();
    const move = () => place();
    document.addEventListener("mousedown", off); document.addEventListener("keydown", esc);
    window.addEventListener("resize", move); window.addEventListener("scroll", move, true);
    return () => { closing(); document.removeEventListener("mousedown", off); document.removeEventListener("keydown", esc); window.removeEventListener("resize", move); window.removeEventListener("scroll", move, true); };
  }, [open]); // eslint-disable-line
  const render = (children, props = {}) => open && pos && createPortal(
    <div ref={pop} {...props} className={"pk-pop " + (props.className || "")} style={{ position: "fixed", width, ...pos }} onMouseDown={keep}>{children}</div>,
    document.body
  );
  return { open, setOpen, wrap, render };
}
const keep = e => e.preventDefault(); // clicking a picker doesn't move your cursor out of the text

// an emoji as BHW shows it (JoyPixels image), or the plain character if there's no image for it
function Emo({ e }) {
  const [bad, setBad] = useState(false);
  return bad ? e : <img src={joypixelsUrl(e)} alt={e} draggable="false" loading="lazy" onError={() => setBad(true)} />;
}

const RECENT_KEY = "bhw.recentEmoji";
const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").slice(0, 16); } catch { return []; } };

export function EmojiButton({ className = "", label = "😀", title = "Insert emoji or symbol", onPick }) {
  const { open, setOpen, wrap, render } = usePopover(330, 380);
  const [recent, setRecent] = useState(readRecent);
  const [msg, setMsg] = useState("");
  const pick = em => {
    const ok = onPick ? (onPick(em), true) : insertAtCaret(em);
    if (!ok) { setMsg("Click into a text box first, then pick an emoji."); return; }
    setMsg("");
    const next = [em, ...readRecent().filter(x => x !== em)].slice(0, 16); // shared by every emoji button
    setRecent(next);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch {}
  };
  return (
    <span className={"pk-wrap " + className} ref={wrap} onClick={e => e.stopPropagation()}>
      <button type="button" className="pk-btn" title={title} aria-label={title} aria-expanded={open} onMouseDown={keep} onClick={() => { if (!open) setRecent(readRecent()); setOpen(o => !o); }}>{label}</button>
      {render(<>
        <div className="pk-note">Emoji as they look on BHW. Click to insert at your cursor.</div>
        {msg && <div className="pk-msg" role="alert">{msg}</div>}
        {recent.length > 0 && <><div className="pk-h">Recently used</div><div className="pk-grid">{recent.map(em => <button key={"r" + em} type="button" onMouseDown={keep} onClick={() => pick(em)} title={em}><Emo e={em} /></button>)}</div></>}
        {EMOJI_GROUPS.map(([name, list]) => (
          <React.Fragment key={name}>
            <div className="pk-h">{name}</div>
            <div className="pk-grid">{list.map(em => <button key={em} type="button" onMouseDown={keep} onClick={() => pick(em)} title={em}><Emo e={em} /></button>)}</div>
          </React.Fragment>
        ))}
      </>, { className: "pk-emoji", role: "dialog", "aria-label": "Emoji and symbols" })}
    </span>
  );
}

// Electric highlight colours by family (yellow, orange, red, pink, purple, blue, cyan, green); onPick(hex)
export function NamedColorsButton({ onPick, label = "🌈", title = "Highlight colours", className = "", value }) {
  const { open, setOpen, wrap, render } = usePopover(300, 460);
  const [hover, setHover] = useState(null);
  const cur = String(value || "").toUpperCase();
  const shown = hover || COLOR_GROUPS.flatMap(([, l]) => l).find(([, hex]) => hex === cur) || null;
  return (
    <span className={"pk-wrap " + className} ref={wrap} onClick={e => e.stopPropagation()}>
      <button type="button" className="pk-btn" title={title} aria-label={title} aria-expanded={open} onMouseDown={keep} onClick={() => setOpen(o => !o)}>{label}</button>
      {render(<>
        <div className="pk-h" style={{ marginTop: 0 }}>{title}</div>
        {COLOR_GROUPS.map(([family, list]) => (
          <div className="pk-fam" key={family}>
            <span className="pk-fam-name">{family}</span>
            <div className="pk-swatches">
              {list.map(([name, hex]) => (
                <button key={hex} type="button" className={"pk-sw" + (hex === cur ? " on" : "")} style={{ background: hex }}
                  title={`${name} ${hex}`} aria-label={`${name} ${hex}`}
                  onMouseEnter={() => setHover([name, hex])} onMouseLeave={() => setHover(null)} onFocus={() => setHover([name, hex])} onBlur={() => setHover(null)}
                  onMouseDown={keep} onClick={() => { onPick(hex); setOpen(false); }} />
              ))}
            </div>
          </div>
        ))}
        <div className="pk-foot" aria-live="polite">
          {shown ? <><span className="pk-dot" style={{ background: shown[1] }} /><b>{shown[0]}</b><span className="pk-hex">{shown[1]}</span></> : <span className="pk-hex">Point at a colour to see its name</span>}
        </div>
      </>, { className: "pk-colors", role: "dialog", "aria-label": title })}
    </span>
  );
}

// Fonts BHW allows (its editor's font list). Each one is shown in its own style; hovering a font calls
// onPreview(font) so the text can show it live; onPreview(null) when you move away or close.
export function FontPicker({ fonts, value, onPick, onPreview, defaultLabel, label, title = "Font", className = "" }) {
  const { open, setOpen, wrap, render } = usePopover(240, 360, () => onPreview?.(null));
  const [hi, setHi] = useState(-1);
  const opts = [...(defaultLabel ? [["", defaultLabel]] : []), ...fonts.map(f => [f, f])];
  const show = i => { setHi(i); onPreview?.(i < 0 ? null : opts[i][0]); };
  const pick = f => { onPreview?.(null); onPick(f); setOpen(false); };
  const onKey = e => {
    if (!open) return;
    if (e.key === "ArrowDown") { e.preventDefault(); show(Math.min(opts.length - 1, hi + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); show(Math.max(0, hi - 1)); }
    else if (e.key === "Enter" && hi >= 0) { e.preventDefault(); pick(opts[hi][0]); }
  };
  const cur = opts.find(([f]) => f === (value || ""));
  return (
    <span className={"pk-wrap font-pick " + className} ref={wrap} onClick={e => e.stopPropagation()}>
      <button type="button" className="pk-btn font-btn" title={title} aria-label={title} aria-haspopup="listbox" aria-expanded={open}
        onMouseDown={keep} onKeyDown={onKey} onClick={() => { setHi(-1); setOpen(o => !o); }}
        style={{ fontFamily: value ? `"${value}"` : undefined }}>
        {label || (cur ? cur[1] : value || "Font")} <span aria-hidden="true">▾</span>
      </button>
      {render(<div role="listbox" aria-label={title} onMouseLeave={() => show(-1)}>
        <div className="pk-h" style={{ marginTop: 0 }}>Fonts BHW supports · hover to preview</div>
        {opts.map(([f, l], i) => (
          <button key={f || "default"} type="button" role="option" aria-selected={(value || "") === f}
            className={"font-opt" + ((value || "") === f ? " on" : "") + (hi === i ? " hi" : "")}
            style={{ fontFamily: f ? `"${f}"` : undefined }}
            onMouseDown={keep} onMouseEnter={() => show(i)} onFocus={() => show(i)} onClick={() => pick(f)}>
            <span>{l}</span>{(value || "") === f && <span aria-hidden="true">✓</span>}
          </button>
        ))}
      </div>, { className: "pk-fonts" })}
    </span>
  );
}
