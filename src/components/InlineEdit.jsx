import React, { useEffect, useRef } from "react";
import { useStore } from "../store.js";
import { resolveColor, XF_SIZES, DIVIDER_STYLES, readAndCompressImage, headingGradient, compileBlock, makeCtx, renderBBCode } from "../lib/core.js";
import RichText from "./RichText.jsx";
import HeadingStyle from "./HeadingTools.jsx";
import { canEditVisually } from "../lib/richtext.js";

// A plain text field drawn in place on the post (no formatting): headline, subtitle, button label…
export function InlinePlain({ value, onChange, style, placeholder, upper, onEnter, onBackspaceEmpty, focusKey, className = "" }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current && ref.current.innerText !== (value || "")) ref.current.innerText = value || ""; }, [value]);
  useEffect(() => { if (focusKey && pendingFocus.key === focusKey && ref.current) { pendingFocus.key = null; ref.current.focus(); const r = document.createRange(); r.selectNodeContents(ref.current); r.collapse(false); const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r); } });
  return <div ref={ref} className={"inline-plain " + className} contentEditable="plaintext-only" suppressContentEditableWarning spellCheck data-ph={placeholder || ""}
    style={{ ...style, textTransform: upper ? "uppercase" : undefined }}
    onClick={e => e.stopPropagation()}
    onKeyDown={e => {
      if (e.key === "Enter") { e.preventDefault(); if (onEnter) onEnter(); else e.currentTarget.blur(); }
      else if (e.key === "Backspace" && onBackspaceEmpty && !e.currentTarget.innerText.trim()) { e.preventDefault(); onBackspaceEmpty(); }
    }}
    onInput={e => onChange(e.currentTarget.innerText.replace(/\n/g, " "))} />;
}

// which list row should take the cursor after Enter / Backspace re-renders the list
const pendingFocus = { key: null };

// Editable list: one row per item. Enter = new item below, Backspace on an empty item = remove it.
export function InlineList({ items, onChange, id, bullet = "•", placeholder = "Item", style, bulletStyle }) {
  const list = items.length ? items : [""];
  const setAt = (i, v) => { const a = [...list]; a[i] = v; onChange(a); };
  const addAfter = i => { const a = [...list]; a.splice(i + 1, 0, ""); pendingFocus.key = `${id}:${i + 1}`; onChange(a); };
  const remove = i => { if (list.length <= 1) return; const a = [...list]; a.splice(i, 1); pendingFocus.key = `${id}:${Math.max(0, i - 1)}`; onChange(a); };
  return <div className="inline-list">
    {list.map((v, i) => (
      <div className="inline-li" key={i}>
        <span className="inline-bullet" style={bulletStyle}>{typeof bullet === "function" ? bullet(i) : bullet}</span>
        <InlinePlain value={v} onChange={x => setAt(i, x)} placeholder={placeholder} style={style} focusKey={`${id}:${i}`}
          onEnter={() => addAfter(i)} onBackspaceEmpty={() => remove(i)} />
        {list.length > 1 && <button type="button" className="inline-x" title="Remove" onClick={e => { e.stopPropagation(); remove(i); }}>✕</button>}
      </div>
    ))}
    <button type="button" className="inline-add" onClick={e => { e.stopPropagation(); addAfter(list.length - 1); }}>＋ Add</button>
  </div>;
}

const SectionLabel = ({ value, onChange, color, placeholder = "SECTION TITLE (optional)" }) => (
  <div style={{ textAlign: "center", marginBottom: 6 }}>
    <InlinePlain value={value} onChange={onChange} upper placeholder={placeholder} style={{ display: "inline-block", minWidth: 120, fontFamily: "Courier New, monospace", fontSize: 11, color, letterSpacing: 1 }} />
  </div>
);

// where the user clicked to start editing, so the cursor lands there (not at the end)
export const lastClick = { x: 0, y: 0, t: 0, snippet: "", offset: 0 };
function useCaretFromClick(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el || Date.now() - lastClick.t > 800) return;
    if (lastClick.snippet) {
      // put the cursor inside the words that were double-clicked
      const snip = lastClick.snippet; lastClick.snippet = "";
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const i = n.nodeValue.indexOf(snip);
        if (i < 0) continue;
        const host = n.parentElement?.closest("[contenteditable]");
        if (!host) continue;
        host.focus();
        const r = document.createRange(); r.setStart(n, Math.min(n.nodeValue.length, i + lastClick.offset)); r.collapse(true);
        const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
        return;
      }
      const first = el.querySelector("[contenteditable]"); if (first) first.focus();
      return;
    }
    if (!document.caretRangeFromPoint) return;
    const r = document.caretRangeFromPoint(lastClick.x, lastClick.y);
    if (!r || !el.contains(r.startContainer)) return;
    let host = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
    host = host?.closest("[contenteditable]");
    if (!host) return;
    host.focus();
    const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }, []); // eslint-disable-line
}

const INLINE_TYPES = new Set(["paragraph", "quote", "highlight", "heading", "cta", "features", "pricing", "comparison", "service", "spoiler", "faq", "divider", "spacer", "gallery"]);

// Can this section be edited in place on the post? (images keep their drag-to-resize handle instead)
export function canInline(b) {
  if (!INLINE_TYPES.has(b.type)) return false;
  if (b.type === "paragraph" || b.type === "quote" || b.type === "highlight") return canEditVisually(b.text);
  return true;
}

// rich text where possible, plain BBCode box otherwise
function RichOrCode({ value, onChange, theme, style, rows = 3 }) {
  if (canEditVisually(value)) return <RichText inline value={value} onChange={onChange} theme={theme} editorStyle={style} />;
  return <textarea className="inline-code" rows={rows} value={value || ""} onClick={e => e.stopPropagation()} onChange={e => onChange(e.target.value)} />;
}

// a section drawn exactly as it will look on BHW (not editable)
function Rendered({ b, acc }) {
  const html = b.type === "spacer"
    ? `<div style="height:${(Number(b.lines) || 1) * 1.5}em;display:flex;align-items:center;justify-content:center;"><span class="hint" style="opacity:.55;font-size:10.5px;">↕ spacing · ${Number(b.lines) || 1} line(s)</span></div>`
    : renderBBCode(compileBlock(b, makeCtx(acc, true)).replace(/\u200b/g, ""));
  return <div className="inline-rendered" dangerouslySetInnerHTML={{ __html: html }} />;
}

// The section drawn as editable text, styled like the post
export default function InlineBlock({ b, acc, focus = true }) {
  const wrap = useRef(null);
  useCaretFromClick(wrap);
  return <div ref={wrap}><InlineFields b={b} acc={acc} focus={focus} /></div>;
}

function InlineFields({ b, acc, focus }) {
  const st = useStore.getState;
  const t = acc.theme, s = acc.style || {};
  const set = k => v => st().updateBlock(b.id, d => { d[k] = v; });
  const px = n => (XF_SIZES[String(n)] || "15px");
  const bodyFont = `${s.bodyFont || "Verdana"}, Verdana, Arial, sans-serif`, headFont = `${b.font || s.headingFont || "Georgia"}, Georgia, serif`;

  if (b.type === "paragraph") {
    const color = resolveColor(b.color, t);
    return <RichText inline autoFocus={focus} value={b.text} onChange={set("text")} theme={t}
      editorStyle={{ fontFamily: b.font ? `${b.font}, ${bodyFont}` : bodyFont, fontSize: px(b.size || s.bodySize || "4"), color: color || undefined, textAlign: (b.align || "LEFT").toLowerCase(), fontWeight: b.bold ? 700 : undefined, fontStyle: b.italic ? "italic" : undefined }} />;
  }
  if (b.type === "quote") {
    return <div className="inline-quote">
      <RichText inline autoFocus={focus} value={b.text} onChange={set("text")} theme={t}
        editorStyle={{ fontFamily: headFont, fontSize: px("4"), fontStyle: "italic", textAlign: b.align === "CENTER" ? "center" : "left" }} />
      <InlinePlain value={b.author} onChange={set("author")} placeholder="Author (optional)" style={{ fontSize: 12, opacity: .7, marginTop: 4 }} />
    </div>;
  }
  if (b.type === "highlight") {
    return <div className="inline-box" style={{ borderColor: t.primary }}>
      <InlinePlain value={b.title} onChange={set("title")} placeholder="Title (optional)" upper style={{ fontWeight: 700, color: t.primary, marginBottom: 4 }} />
      <RichText inline autoFocus={focus} value={b.text} onChange={set("text")} theme={t} editorStyle={{ fontFamily: bodyFont, fontSize: px("3") }} />
    </div>;
  }
  if (b.type === "heading") {
    const al = (b.align || "CENTER").toLowerCase();
    const color = resolveColor(b.color, t) || t.primary;
    const grad = b.gradient === null || b.gradient === undefined ? !!s.gradient : !!b.gradient;
    // show the gradient while editing (text filled with the gradient, the cursor stays visible)
    const gradStyle = grad && b.title?.trim() ? { backgroundImage: `linear-gradient(90deg, ${headingGradient(b, t).join(", ")})`, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", WebkitTextFillColor: "transparent", caretColor: t.primary, display: "inline-block", maxWidth: "100%" } : { color };
    const look = { fontWeight: b.bold === false ? 400 : 700, fontStyle: b.italic ? "italic" : undefined, textDecoration: b.underline ? "underline" : undefined, textTransform: b.upper ? "uppercase" : undefined };
    return <div style={{ textAlign: al, position: "relative" }}>
      {focus && <div className="head-bar"><HeadingStyle b={b} def={s.headingFont || "Georgia"} compact /></div>}
      <InlinePlain value={b.kicker} onChange={set("kicker")} placeholder="SMALL LABEL (optional)" upper style={{ fontFamily: "Courier New, monospace", fontSize: 10, color: "#94A3B8", letterSpacing: 1 }} />
      <InlinePlain value={b.title} onChange={set("title")} placeholder="Headline" upper={!!b.upper} style={{ fontFamily: headFont, fontSize: px(b.size || "7"), lineHeight: 1.2, ...look, ...gradStyle }} />
      <InlinePlain value={b.subtitle} onChange={set("subtitle")} placeholder="Subtitle (optional)" style={{ fontFamily: headFont, fontSize: px("4"), fontStyle: "italic", color: t.secondary }} />
    </div>;
  }
  const up = (fn) => st().updateBlock(b.id, fn);
  const small = { fontFamily: bodyFont, fontSize: px("3") };

  if (b.type === "features") {
    const numbered = (b.layout || s.featuresLayout) === "numbered";
    return <div className="inline-box" style={{ borderColor: t.primary }}>
      <SectionLabel value={b.title} onChange={set("title")} color={t.primary} placeholder="FEATURES TITLE (optional)" />
      <InlineList id={b.id + "f"} items={b.items || []} onChange={v => up(d => { d.items = v; })} placeholder="Feature (Title: detail)" style={small}
        bullet={numbered ? (i => `${i + 1}.`) : "✦"} bulletStyle={{ color: t.accent }} />
    </div>;
  }
  if (b.type === "pricing") {
    const tiers = b.tiers || [];
    const setT = (i, k) => v => up(d => { d.tiers[i][k] = v; });
    return <div>
      <SectionLabel value={b.title} onChange={set("title")} color={t.primary} placeholder="PRICING TITLE (optional)" />
      <div className="inline-tiers">
        {tiers.map((tr, i) => (
          <div key={i} className="inline-tier" style={{ borderColor: tr.featured ? t.accent : "rgba(127,127,127,.35)" }}>
            <button type="button" className="inline-x tier-x" title="Remove package" onClick={e => { e.stopPropagation(); up(d => { d.tiers.splice(i, 1); }); }}>✕</button>
            <InlinePlain value={tr.name} onChange={setT(i, "name")} upper placeholder="PACKAGE NAME" style={{ fontWeight: 700, color: t.primary, textAlign: "center", fontSize: px("4") }} />
            <InlinePlain value={tr.price} onChange={setT(i, "price")} placeholder="$ price" style={{ fontWeight: 700, color: t.accent, textAlign: "center", fontSize: px("6") }} />
            <InlineList id={b.id + "t" + i} items={String(tr.details || "").split(/\n|\s*[,;]\s*/).map(x => x.trim()).filter(Boolean)} onChange={v => up(d => { d.tiers[i].details = v.join("\n"); })} placeholder="What's included" style={small} bullet="✓" bulletStyle={{ color: t.accent }} />
            <InlinePlain value={tr.ctaText} onChange={setT(i, "ctaText")} placeholder="Button text (optional)" style={{ textAlign: "center", fontSize: px("3"), fontWeight: 700, color: t.primary, marginTop: 6 }} />
            <label className="inline-check" onClick={e => e.stopPropagation()}><input type="checkbox" checked={!!tr.featured} onChange={e => up(d => { d.tiers[i].featured = e.target.checked; })} /> Highlight</label>
          </div>
        ))}
        <button type="button" className="inline-add tier-add" onClick={e => { e.stopPropagation(); up(d => { d.tiers.push({ name: "", price: "", details: "", ctaText: "", ctaUrl: "", featured: false }); }); }}>＋ Package</button>
      </div>
      <InlinePlain value={b.note} onChange={set("note")} placeholder="Small note under the prices (optional)" style={{ textAlign: "center", fontSize: px("2"), color: "#94A3B8", marginTop: 6 }} />
    </div>;
  }
  if (b.type === "comparison") {
    const headers = b.headers || [], rows = b.rows || [];
    const plain = b.style === "plain";
    const Cell = ({ value, onChange, head }) => plain
      ? <RichOrCode value={value} onChange={onChange} theme={t} style={{ fontFamily: bodyFont, fontSize: px(head ? "4" : "3") }} />
      : <InlinePlain value={value} onChange={onChange} placeholder={head ? "Column" : "…"} />;
    return <div>
      <SectionLabel value={b.title} onChange={set("title")} color={t.primary} placeholder="TABLE TITLE (optional)" />
      <table className="inline-table"><thead><tr>
        {headers.map((h, ci) => <th key={ci} style={{ color: plain ? undefined : t.primary, textAlign: plain ? "left" : undefined }}>
          {Cell({ value: h, onChange: v => up(d => { d.headers[ci] = v; }), head: true })}
          {headers.length > 2 && <button type="button" className="inline-x" title="Remove column" onClick={e => { e.stopPropagation(); up(d => { d.headers.splice(ci, 1); d.rows.forEach(r => r.splice(ci, 1)); }); }}>✕</button>}
        </th>)}
        <th className="inline-col-add"><button type="button" className="inline-add" title="Add column" onClick={e => { e.stopPropagation(); up(d => { d.headers.push(""); d.rows.forEach(r => r.push("")); }); }}>＋</button></th>
      </tr></thead><tbody>
        {rows.map((r, ri) => <tr key={ri}>
          {headers.map((_, ci) => <td key={ci}>{Cell({ value: r[ci], onChange: v => up(d => { d.rows[ri][ci] = v; }) })}</td>)}
          <td className="inline-col-add"><button type="button" className="inline-x" title="Remove row" onClick={e => { e.stopPropagation(); up(d => { d.rows.splice(ri, 1); }); }}>✕</button></td>
        </tr>)}
      </tbody></table>
      <button type="button" className="inline-add" onClick={e => { e.stopPropagation(); up(d => { d.rows.push(d.headers.map(() => "")); }); }}>＋ Row</button>
    </div>;
  }
  if (b.type === "service") {
    return <div className="inline-box" style={{ borderColor: t.primary }}>
      <div style={{ display: "flex", gap: 6, alignItems: "baseline", flexWrap: "wrap" }}>
        <InlinePlain value={b.icon} onChange={set("icon")} placeholder="◈" style={{ fontSize: px("5"), color: t.primary, minWidth: 18 }} />
        <InlinePlain value={b.title} onChange={set("title")} placeholder="Service name" style={{ fontFamily: headFont, fontSize: px("5"), fontWeight: 700, color: t.primary }} />
        <InlinePlain value={b.price} onChange={set("price")} placeholder="price (optional)" style={{ fontWeight: 700, color: t.accent }} />
      </div>
      <RichOrCode value={b.description} onChange={set("description")} theme={t} style={{ ...small, margin: "6px 0" }} />
      <InlineList id={b.id + "s"} items={b.bullets || []} onChange={v => up(d => { d.bullets = v; })} placeholder="What's included" style={small} bullet="▸" bulletStyle={{ color: t.accent }} />
    </div>;
  }
  if (b.type === "spoiler") {
    const items = b.items || [];
    const imgs = items.length > 0 && <div className="inline-spoiler-imgs">
      {items.map((it, i) => (
        <figure key={i}>
          {(it.localData || it.url) ? <img src={it.localData || it.url} alt={it.caption || `Image ${i + 1}`} /> : <div className="inline-noimg">no image</div>}
          <button type="button" className="rm" title="Remove this image" aria-label={`Remove image ${i + 1}`} onClick={e => { e.stopPropagation(); up(d => { d.items.splice(i, 1); }); }}>✕</button>
        </figure>
      ))}
    </div>;
    const addFiles = async e => {
      const files = [...e.target.files]; e.target.value = "";
      const add = [];
      for (const f of files) add.push({ localData: await readAndCompressImage(f), url: "", attachId: "", useAttach: false, caption: "" });
      up(d => { (d.items = d.items || []).push(...add); });
    };
    const pos = (b.align || "LEFT").toLowerCase(), inside = (b.textAlign || b.align || "LEFT").toLowerCase();
    return <div className="inline-spoiler" style={{ textAlign: inside }}>
      <div className="inline-spoiler-head" style={{ textAlign: pos }}>▸ <InlinePlain value={b.title} onChange={set("title")} placeholder="Click-to-open title" style={{ display: "inline-block", minWidth: 120, fontWeight: 700 }} /></div>
      {b.imagePos === "above" && imgs}
      <RichOrCode value={b.content} onChange={set("content")} theme={t} style={small} rows={5} />
      {b.imagePos !== "above" && imgs}
      <div className="inline-spoiler-add" onClick={e => e.stopPropagation()}>
        <label className="btn btn-xs file-btn">🖼 Add images<input type="file" accept="image/*" multiple onChange={addFiles} /></label>
        <button type="button" className="btn btn-xs" onClick={() => st().setLeftTab("images")}>📚 From library</button>
        <span className="hint">or drop image files here</span>
      </div>
    </div>;
  }
  if (b.type === "faq") {
    const items = b.items?.length ? b.items : [{ q: "", a: "" }];
    return <div>
      <SectionLabel value={b.title} onChange={set("title")} color={t.primary} placeholder="FAQ TITLE (optional)" />
      {items.map((it, i) => (
        <div key={i} className="inline-faq">
          <div style={{ display: "flex", gap: 6, alignItems: "baseline" }}>
            <span style={{ color: t.primary, fontWeight: 700 }}>Q</span>
            <InlinePlain value={it.q} onChange={v => up(d => { if (!d.items.length) d.items.push({ q: "", a: "" }); d.items[i].q = v; })} placeholder="Question" style={{ fontWeight: 700, flex: 1 }} />
            <button type="button" className="inline-x" title="Remove question" onClick={e => { e.stopPropagation(); up(d => { d.items.splice(i, 1); }); }}>✕</button>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "baseline" }}>
            <span style={{ color: t.accent, fontWeight: 700 }}>A</span>
            <div style={{ flex: 1 }}><RichOrCode value={it.a} onChange={v => up(d => { if (!d.items.length) d.items.push({ q: "", a: "" }); d.items[i].a = v; })} theme={t} style={small} /></div>
          </div>
        </div>
      ))}
      <button type="button" className="inline-add" onClick={e => { e.stopPropagation(); up(d => { d.items.push({ q: "", a: "" }); }); }}>＋ Question</button>
    </div>;
  }
  if (b.type === "gallery") {
    return <div>
      <SectionLabel value={b.title} onChange={set("title")} color={t.secondary} placeholder="GALLERY TITLE (optional)" />
      <div className="inline-gallery">
        {(b.items || []).map((it, i) => (
          <figure key={i}>
            {(it.localData || it.url) ? <img src={it.localData || it.url} alt="" /> : <div className="inline-noimg">no image</div>}
            <InlinePlain value={it.caption} onChange={v => up(d => { d.items[i].caption = v; })} placeholder="Caption (optional)" style={{ fontSize: 11, color: "#94A3B8", textAlign: "center" }} />
          </figure>
        ))}
      </div>
      <div className="hint" style={{ textAlign: "center" }}>Add or replace images in the panel on the right, or drop files here.</div>
    </div>;
  }
  // dividers and spacing: always show the real line / space; the style buttons appear when you click it
  if (b.type === "divider") {
    return <div>
      <Rendered b={b} acc={acc} />
      {focus && <div className="inline-chips">
        <span className="hint">Divider style:</span>
        {Object.entries(DIVIDER_STYLES).map(([k, l]) => <button key={k} type="button" className={(b.style || s.divider) === k ? "on" : ""} onClick={e => { e.stopPropagation(); up(d => { d.style = k; }); }}>{l}</button>)}
      </div>}
    </div>;
  }
  if (b.type === "spacer") {
    return <div>
      <Rendered b={b} acc={acc} />
      {focus && <div className="inline-chips">
        <span className="hint">Empty space:</span>
        {[1, 2, 3, 4, 6].map(n => <button key={n} type="button" className={Number(b.lines) === n ? "on" : ""} onClick={e => { e.stopPropagation(); up(d => { d.lines = n; }); }}>{n} line{n > 1 ? "s" : ""}</button>)}
      </div>}
    </div>;
  }
  if (b.type === "custom") {
    return <div>
      <textarea className="inline-code" rows={Math.min(18, Math.max(4, (b.bbcode || "").split("\n").length + 1))} value={b.bbcode || ""} onClick={e => e.stopPropagation()} onChange={e => set("bbcode")(e.target.value)} />
      <div className="hint">This BBCode can't be split into normal sections (video, complex table…), so edit it here.</div>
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
