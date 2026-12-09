import { EmojiButton, NamedColorsButton, snapIntoText, FontPicker } from "./Pickers.jsx";
import { XF_FONTS } from "../lib/core.js";
import React, { useEffect, useRef, useState } from "react";
import { useStore } from "../store.js";
import { bbToHtml, htmlToBB, canEditVisually } from "../lib/richtext.js";
import { looksLikeBBCode } from "../lib/bbimport.js";

const SIZES = [["", "Size"], ["2", "Tiny"], ["3", "Small"], ["4", "Normal"], ["5", "Large"], ["6", "X-large"], ["7", "Huge"]];
const PRESETS = ["#FFFFFF", "#EF4444", "#22C55E", "#F59E0B", "#38BDF8", "#A855F7"];

// Visual text editor: each line is plain formatted text you can click and type in.
// Saves as XenForo BBCode. "BBCode" switch shows the code; text with images/tables/spoilers opens there.
export default function RichText({ value, onChange, rows = 5, theme, primary, children, inline = false, editorStyle, autoFocus = false }) {
  const dark = useStore(s => s.data.previewTheme) !== "light";
  const visualOk = canEditVisually(value);
  const [mode, setMode] = useState(visualOk ? "visual" : "code");
  const ed = useRef(null);
  const bar = useRef(null);
  // inline toolbar: slide it left if it would stick out past the post's right edge
  const placeBar = () => {
    if (!inline || !bar.current || !ed.current) return;
    bar.current.style.left = "0px";
    const area = ed.current.closest(".bbWrapper") || ed.current.closest(".canvas-scroll") || document.body;
    const ar = area.getBoundingClientRect();
    const z = area.offsetWidth ? ar.width / area.offsetWidth || 1 : 1; // the post may be zoomed
    bar.current.style.maxWidth = `${Math.floor(ar.width / z)}px`;
    const br = bar.current.getBoundingClientRect();
    if (br.width && br.right > ar.right) bar.current.style.left = `${Math.max(ar.left - br.left, ar.right - br.right) / z}px`;
  };
  const lastOut = useRef(null);     // what we last sent up (so our own edits don't reset the caret)
  const savedRange = useRef(null);

  // load text into the editor when it changes from outside (another section selected, undo, AI rewrite…)
  useEffect(() => {
    if (mode !== "visual" || !ed.current) return;
    if (value === lastOut.current) return;
    ed.current.innerHTML = bbToHtml(value || "");
    lastOut.current = value;
  }, [value, mode]);
  useEffect(() => { if (!canEditVisually(value) && mode === "visual") setMode("code"); }, [value]); // eslint-disable-line
  // another section selected: start in the right mode for its text
  const selectedId = useStore(s => s.selectedId);
  useEffect(() => { lastOut.current = null; setMode(canEditVisually(value) ? "visual" : "code"); }, [selectedId]); // eslint-disable-line

  const preview = useRef(null); // while hovering a font: { html, start, end } to put back afterwards
  const emit = () => {
    if (!ed.current || preview.current) return; // a font preview is not an edit
    if (!ed.current.firstChild) ed.current.innerHTML = "<div><br></div>";
    const bb = htmlToBB(ed.current);
    lastOut.current = bb;
    if (bb !== value) onChange(bb);
  };

  // a toolbar click with no text selected applies to the whole line the cursor is on
  const lineSelect = () => {
    const sel = window.getSelection();
    if (!sel.rangeCount || !ed.current.contains(sel.anchorNode)) {
      if (savedRange.current) { sel.removeAllRanges(); sel.addRange(savedRange.current); } else return;
    }
    if (!sel.isCollapsed) return;
    let n = sel.anchorNode;
    // the cursor can sit on the editor box itself (e.g. after clicking its edge): use the line next to it
    if (n === ed.current) n = ed.current.childNodes[Math.min(sel.anchorOffset, ed.current.childNodes.length - 1)] || ed.current.lastChild;
    while (n && n.parentNode !== ed.current) n = n.parentNode;
    if (!n) return;
    const r = document.createRange();
    r.selectNodeContents(n);
    sel.removeAllRanges(); sel.addRange(r);
  };
  const cmd = (name, arg) => {
    ed.current.focus();
    lineSelect();
    document.execCommand("styleWithCSS", false, false);
    document.execCommand(name, false, arg);
    emit();
  };
  const align = how => {
    ed.current.focus();
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    for (const line of [...ed.current.children]) {
      if (r.intersectsNode(line)) line.style.textAlign = how === "left" ? "" : how;
    }
    emit();
  };
  const keep = e => e.preventDefault(); // toolbar buttons don't steal the cursor

  // selection as character positions, so it can be put back after the editor's content is restored
  const getOffsets = () => {
    const sel = window.getSelection();
    if (!sel.rangeCount || !ed.current.contains(sel.anchorNode)) return null;
    const r = sel.getRangeAt(0), pre = document.createRange();
    pre.selectNodeContents(ed.current); pre.setEnd(r.startContainer, r.startOffset);
    const start = pre.toString().length;
    return { start, end: start + r.toString().length };
  };
  const setOffsets = ({ start, end }) => {
    const w = document.createTreeWalker(ed.current, NodeFilter.SHOW_TEXT);
    let n, pos = 0, sNode = null, sOff = 0, eNode = null, eOff = 0;
    while ((n = w.nextNode())) {
      const len = n.nodeValue.length;
      if (!sNode && start <= pos + len) { sNode = n; sOff = start - pos; }
      if (end <= pos + len) { eNode = n; eOff = end - pos; break; }
      pos += len;
    }
    if (!sNode || !eNode) return;
    const r = document.createRange(); r.setStart(sNode, sOff); r.setEnd(eNode, eOff);
    const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
  };
  // show the selected text (or the cursor's line) in a font without saving it
  const previewFont = font => {
    if (!ed.current) return;
    if (font === null) { // put everything back
      if (preview.current) { ed.current.innerHTML = preview.current.html; const p = preview.current; preview.current = null; setOffsets(p); }
      return;
    }
    ed.current.focus();
    if (!preview.current) {
      lineSelect();
      const o = getOffsets();
      if (!o) return;
      preview.current = { html: ed.current.innerHTML, ...o };
    } else { ed.current.innerHTML = preview.current.html; setOffsets(preview.current); }
    document.execCommand("styleWithCSS", false, false);
    document.execCommand("fontName", false, font);
  };
  const pickFont = font => { previewFont(null); if (font) cmd("fontName", font); };
  // turn the current line(s) into bullets (or back into normal lines)
  const toggleList = kind => {
    ed.current.focus();
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const r = sel.getRangeAt(0);
    const lines = [...ed.current.children].filter(l => r.intersectsNode(l));
    const allOn = lines.length && lines.every(l => l.getAttribute("data-li") === kind);
    lines.forEach(l => allOn ? l.removeAttribute("data-li") : l.setAttribute("data-li", kind));
    emit();
  };
  const onKeyDown = e => {
    if (e.key !== "Enter" || e.shiftKey) return;
    const sel = window.getSelection();
    let n = sel.anchorNode;
    while (n && n.parentNode !== ed.current) n = n.parentNode;
    if (n?.nodeType === 1 && n.getAttribute("data-li") && !n.textContent.trim()) { e.preventDefault(); n.removeAttribute("data-li"); emit(); }
  };
  const remember = () => { const s = window.getSelection(); if (s.rangeCount && ed.current?.contains(s.anchorNode)) savedRange.current = s.getRangeAt(0).cloneRange(); };

  const onPaste = e => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain") || "";
    if (looksLikeBBCode(text) && canEditVisually(text)) document.execCommand("insertHTML", false, bbToHtml(text));
    else document.execCommand("insertText", false, text);
    emit();
  };

  useEffect(() => {
    if (!autoFocus || !ed.current) return;
    ed.current.focus();
    const r = document.createRange(); r.selectNodeContents(ed.current); r.collapse(false);
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }, []); // eslint-disable-line

  const colors = [...(theme ? [theme.primary, theme.secondary, theme.accent] : []), ...PRESETS].filter((c, i, a) => c && a.indexOf(c) === i);

  return (
    <div className={"rt" + (inline ? " rt-inline" : "")} onClick={inline ? e => e.stopPropagation() : undefined}>
      <div className="rt-bar" ref={bar}>
        {mode === "visual" ? <>
          <button type="button" title="Bold (Ctrl+B)" onMouseDown={keep} onClick={() => cmd("bold")}><b>B</b></button>
          <button type="button" title="Italic (Ctrl+I)" onMouseDown={keep} onClick={() => cmd("italic")}><i>I</i></button>
          <button type="button" title="Underline (Ctrl+U)" onMouseDown={keep} onClick={() => cmd("underline")}><u>U</u></button>
          <span className="rt-sep" />
          {colors.map(c => <button key={c} type="button" className="rt-swatch" title={`Colour ${c}`} style={{ background: c }} onMouseDown={keep} onClick={() => cmd("foreColor", c)} />)}
          <label className="rt-custom" title="Any colour" onMouseDown={remember}>🎨<input type="color" onChange={e => cmd("foreColor", e.target.value.toUpperCase())} /></label>
          <NamedColorsButton onPick={c => cmd("foreColor", c)} />
          <span className="rt-sep" />
          <FontPicker fonts={XF_FONTS} value="" label="Aa" title="Font (hover to preview on the selected text)" onPreview={previewFont} onPick={pickFont} />
          <select title="Text size" value="" onMouseDown={remember} onChange={e => { if (e.target.value) cmd("fontSize", e.target.value); }}>
            {SIZES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <span className="rt-sep" />
          <button type="button" title="Align left" onMouseDown={keep} onClick={() => align("left")}>⯇</button>
          <button type="button" title="Center" onMouseDown={keep} onClick={() => align("center")}>≡</button>
          <button type="button" title="Align right" onMouseDown={keep} onClick={() => align("right")}>⯈</button>
          <span className="rt-sep" />
          <button type="button" title="Bullet list" onMouseDown={keep} onClick={() => toggleList("ul")}>•≡</button>
          <button type="button" title="Numbered list" onMouseDown={keep} onClick={() => toggleList("ol")}>1.</button>
          <span className="rt-sep" />
          <button type="button" title="Link" onMouseDown={keep} onClick={() => { remember(); const u = prompt("Link URL (leave empty to remove the link)", "https://"); if (u === null) return; if (savedRange.current) { const s = window.getSelection(); s.removeAllRanges(); s.addRange(savedRange.current); } cmd(u.trim() && u.trim() !== "https://" ? "createLink" : "unlink", u.trim()); }}>🔗</button>
          <button type="button" title="Clear formatting" onMouseDown={keep} onClick={() => { cmd("removeFormat"); cmd("unlink"); }}>⌫</button>
          <span className="rt-sep" />
          <EmojiButton onPick={em => {
            ed.current.focus();
            const s = window.getSelection();
            const r = s.rangeCount && ed.current.contains(s.anchorNode) ? s.getRangeAt(0) : savedRange.current;
            if (r) { s.removeAllRanges(); s.addRange(snapIntoText(r)); }
            document.execCommand("insertText", false, em); emit(); remember();
          }} />
        </> : <><span className="hint">BBCode</span><EmojiButton /></>}
        {!inline && <><span style={{ flex: 1 }} />
        <div className="seg rt-mode">
          <button type="button" className={mode === "visual" ? "on" : ""} disabled={!visualOk} title={visualOk ? "Edit as formatted text" : "This text has images, tables or spoilers: edit it as BBCode"}
            onClick={() => { lastOut.current = null; setMode("visual"); }}>Text</button>
          <button type="button" className={mode === "code" ? "on" : ""} onClick={() => setMode("code")}>BBCode</button>
        </div></>}
      </div>
      {mode === "visual"
        ? <div ref={ed} className={inline ? "rt-editor-inline" : "rt-editor" + (dark ? " dark" : "")} contentEditable suppressContentEditableWarning spellCheck
            data-primary={primary ? "1" : undefined} style={inline ? editorStyle : { minHeight: Math.max(3, rows) * 22 }}
            onInput={emit} onKeyDown={onKeyDown} onFocus={() => requestAnimationFrame(placeBar)} onBlur={() => { remember(); emit(); }} onKeyUp={remember} onMouseUp={remember} onPaste={onPaste} />
        : children}
      {mode === "visual" && !inline && <div className="hint">Click any line to edit it. Select words, or just put the cursor on a line, then pick a style.</div>}
    </div>
  );
}
