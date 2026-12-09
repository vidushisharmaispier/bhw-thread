import React, { useRef, useState } from "react";
import RichText from "./RichText.jsx";
import { readAndCompressImage, imgSrcFor, imgStatus, isHex, fixHex, widthPx } from "../lib/core.js";
import { storageReady, storageKeyProblem } from "../lib/supabase.js";
import { NamedColorsButton } from "./Pickers.jsx";
import CropTool from "./CropTool.jsx";

export const Field = ({ label, right, children }) => (
  <div className="f-group">
    {label != null && <label>{label}{right != null && <span>{right}</span>}</label>}
    {children}
  </div>
);

export const Row = ({ cols = 2, children }) => <div className={cols === 3 ? "row-3" : "row-2"}>{children}</div>;

export function TextInput({ value, onChange, placeholder, primary, className, ...rest }) {
  return <input type="text" className={className} value={value ?? ""} placeholder={placeholder || ""} data-primary={primary ? "1" : undefined}
    onChange={e => onChange(e.target.value)} {...rest} />;
}

export function FmtBar({ taRef, value, onChange, theme }) {
  const wrap = (o, c) => {
    const ta = taRef.current;
    if (!ta) return;
    const s = ta.selectionStart, e = ta.selectionEnd, v = value || "";
    const sel = v.slice(s, e) || "text";
    onChange(v.slice(0, s) + o + sel + c + v.slice(e));
    requestAnimationFrame(() => { ta.focus(); ta.setSelectionRange(s + o.length, s + o.length + sel.length); });
  };
  return (
    <div className="fmt-bar">
      <button type="button" title="Bold" onClick={() => wrap("[B]", "[/B]")}><b>B</b></button>
      <button type="button" title="Italic" onClick={() => wrap("[I]", "[/I]")}><i>I</i></button>
      <button type="button" title="Underline" onClick={() => wrap("[U]", "[/U]")}><u>U</u></button>
      {theme && ["primary", "secondary", "accent"].map(k => (
        <button key={k} type="button" title={`${k} color`} style={{ color: theme[k] }} onClick={() => wrap(`[COLOR=${theme[k]}]`, "[/COLOR]")}>A</button>
      ))}
      <button type="button" title="Link" onClick={() => { const u = prompt("Link URL", "https://"); if (u) wrap(`[URL='${u}']`, "[/URL]"); }}>🔗</button>
      <button type="button" title="Inline spoiler" onClick={() => wrap("[ISPOILER]", "[/ISPOILER]")}>◌</button>
      <button type="button" title="Bullet list" onClick={() => wrap("[LIST]\n[*]", "\n[*]Item\n[/LIST]")}>•</button>
    </div>
  );
}

export function TextArea({ value, onChange, rows = 4, mono, fmt, primary, theme, placeholder }) {
  const ref = useRef(null);
  const ta = <textarea ref={ref} rows={rows} className={mono ? "mono" : undefined} value={value ?? ""} placeholder={placeholder || ""}
    data-primary={primary ? "1" : undefined} onChange={e => onChange(e.target.value)} />;
  if (!fmt) return ta;
  const code = <div style={{ display: "flex", flexDirection: "column", gap: 4 }}><FmtBar taRef={ref} value={value} onChange={onChange} theme={theme} />{ta}</div>;
  if (mono) return code; // Custom BBCode sections stay as code
  return <RichText value={value} onChange={onChange} rows={rows} theme={theme} primary={primary}>{code}</RichText>;
}

export function Select({ value, onChange, options, number, className }) {
  return (
    <select className={className} value={value ?? ""} onChange={e => onChange(number ? Number(e.target.value) : e.target.value)}>
      {options.map(([v, l]) => <option key={String(v)} value={v}>{l}</option>)}
    </select>
  );
}

export function Seg({ value, onChange, options }) {
  return (
    <div className="seg">
      {options.map(([v, l]) => <button key={String(v)} type="button" className={(value ?? null) === v ? "on" : ""} onClick={() => onChange(v)}>{l}</button>)}
    </div>
  );
}

export const Check = ({ checked, onChange, label }) => (
  <label className="check"><input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} />{label}</label>
);

export function Range({ label, value, onChange, min, max, step = 1, format = v => v }) {
  return (
    <div className="f-group">
      <label>{label}<span>{format(value)}</span></label>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} />
    </div>
  );
}

export function ColorToken({ value, onChange, theme, allowNone }) {
  const opts = [];
  if (allowNone) opts.push(["", "Default", null]);
  opts.push(["primary", "Primary", theme.primary], ["secondary", "Secondary", theme.secondary], ["accent", "Accent", theme.accent]);
  return (
    <div className="color-token">
      {opts.map(([v, l, c]) => (
        <button key={v || "none"} type="button" title={l} className={"ct-chip" + (c ? "" : " none") + ((value ?? "") === v ? " on" : "")}
          style={c ? { background: c } : undefined} onClick={() => onChange(v)} />
      ))}
      <input type="color" title="Custom color" value={isHex(value) ? fixHex(value) : "#ffffff"} onChange={e => onChange(e.target.value.toUpperCase())} />
      <NamedColorsButton onPick={onChange} title="Highlight colours" value={isHex(value) ? fixHex(value) : ""} />
    </div>
  );
}

export function ListEditor({ items, onChange, placeholder, addLabel = "Add item" }) {
  const set = (i, v) => { const a = [...items]; a[i] = v; onChange(a); };
  const move = (i, d) => { const j = i + d; if (j < 0 || j >= items.length) return; const a = [...items]; [a[i], a[j]] = [a[j], a[i]]; onChange(a); };
  return (
    <div className="list-ed">
      {items.map((v, i) => (
        <div className="list-row" key={i}>
          <input type="text" className="inp" value={v} placeholder={placeholder || ""} onChange={e => set(i, e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); const a = [...items]; a.splice(i + 1, 0, ""); onChange(a); } }} />
          <button className="mini-btn" title="Up" onClick={() => move(i, -1)}>↑</button>
          <button className="mini-btn" title="Down" onClick={() => move(i, 1)}>↓</button>
          <button className="mini-btn del" title="Remove" onClick={() => onChange(items.filter((_, k) => k !== i))}>✕</button>
        </div>
      ))}
      <button className="btn btn-xs" style={{ alignSelf: "flex-start" }} onClick={() => onChange([...items, ""])}>＋ {addLabel}</button>
    </div>
  );
}

export function StatusBadge({ item }) {
  const st = imgStatus(item);
  if (st === "attach") return <span className="badge ok">BHW attachment</span>;
  if (st === "url") return <span className="badge ok">Hosted URL ✓</span>;
  if (st === "local") return (
    <span className="badge warn" title={storageReady
      ? "Only in this browser for now. Press Save to upload it and get a link."
      : `Only in this browser. It can't be uploaded: ${storageKeyProblem || "VITE_SUPABASE_ANON_KEY is empty in .env"}.`}>
      Local only{storageReady ? "" : " · not uploading"}
    </span>
  );
  return <span className="badge muted">Empty</span>;
}

// Upload / URL / BHW attachment for one image. onPatch(fn) receives the item draft.
export function ImageSource({ item, onPatch }) {
  const src = imgSrcFor(item);
  const [cropping, setCropping] = useState(false);
  const onFile = async e => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const data = await readAndCompressImage(f);
    onPatch(it => { it.localData = data; it.url = ""; }, false);
  };
  return (
    <div className="imgsrc">
      <div className="imgsrc-top">
        <div className="imgsrc-thumb">{src ? <img src={src} referrerPolicy="no-referrer" alt="" /> : "🖼"}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 5, flex: 1 }}>
          <div className="f-inline">
            <label className="btn btn-xs file-btn">⬆ Upload<input type="file" accept="image/*" onChange={onFile} /></label>
            {src && !item.useAttach && <button className="btn btn-xs" title="Crop this image" onClick={() => setCropping(true)}>✂ Crop</button>}
            <button className="btn btn-xs btn-danger" onClick={() => onPatch(it => { it.localData = ""; it.url = ""; it.attachId = ""; it.useAttach = false; }, false)}>Remove</button>
            <StatusBadge item={item} />
          </div>
        </div>
      </div>
      <input type="text" className="inp" placeholder="Image URL (imgur, BHW, Supabase, Drive…)" value={item.url || ""}
        onChange={e => { const v = e.target.value.trim(); onPatch(it => { it.url = v; }); }} />
      {cropping && <CropTool src={item.localData || src} onClose={() => setCropping(false)}
        onDone={data => { onPatch(it => { it.localData = data; it.url = ""; delete it.gen; }, false); setCropping(false); }} />}
      <div className="f-inline">
        <input type="text" className="inp" style={{ width: 130 }} placeholder="BHW attachment ID" value={item.attachId || ""}
          onChange={e => { const v = e.target.value.replace(/\D/g, ""); onPatch(it => { it.attachId = v; if (v) it.useAttach = true; }); }} />
        <Check checked={item.useAttach} onChange={v => onPatch(it => { it.useAttach = v; }, false)} label="Use BHW attachment" />
      </div>
    </div>
  );
}

export function WidthControl({ width, onChange }) {
  const px = widthPx(width);
  return (
    <div className="f-group">
      <label>Width<span>{px === null ? "Full width" : `${px}px`}</span></label>
      <input type="range" min={80} max={900} step={10} value={px || 860} onChange={e => onChange(e.target.value, true)} />
      <div className="preset-row">
        {[["Full", "full"], ["200px", "200"], ["300px", "300"], ["450px", "450"], ["600px", "600"], ["750px", "750"]].map(([l, v]) =>
          <button key={v} className="btn btn-xs" onClick={() => onChange(v, false)}>{l}</button>)}
      </div>
    </div>
  );
}

export function GridEditor({ headers, rows, onChange }) {
  const setH = (ci, v) => onChange(d => { d.headers[ci] = v; });
  const setC = (ri, ci, v) => onChange(d => { d.rows[ri][ci] = v; });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div className="grid-ed">
        <table><tbody>
          <tr className="hdr">
            {headers.map((h, ci) => <td key={ci}><input value={h} onChange={e => setH(ci, e.target.value)} /></td>)}
            <td className="ctl" />
          </tr>
          {rows.map((r, ri) => (
            <tr key={ri}>
              {headers.map((_, ci) => <td key={ci}><input value={r[ci] ?? ""} onChange={e => setC(ri, ci, e.target.value)} /></td>)}
              <td className="ctl"><button className="mini-btn del" title="Delete row" onClick={() => onChange(d => { d.rows.splice(ri, 1); }, false)}>✕</button></td>
            </tr>
          ))}
          <tr>
            {headers.map((_, ci) => (
              <td key={ci} className="ctl" style={{ textAlign: "center" }}>
                {ci > 0 && <button className="mini-btn del" onClick={() => onChange(d => { d.headers.splice(ci, 1); d.rows.forEach(r => r.splice(ci, 1)); if (d.highlightCol >= d.headers.length) d.highlightCol = -1; }, false)}>✕ col</button>}
              </td>
            ))}
            <td className="ctl" />
          </tr>
        </tbody></table>
      </div>
      <div className="f-inline">
        <button className="btn btn-xs" onClick={() => onChange(d => { d.rows.push(d.headers.map(() => "")); }, false)}>＋ Row</button>
        <button className="btn btn-xs" onClick={() => onChange(d => { d.headers.push(`Column ${d.headers.length + 1}`); d.rows.forEach(r => r.push("")); }, false)}>＋ Column</button>
      </div>
    </div>
  );
}

export function Logo({ acc, className = "acc-logo", style }) {
  return (
    <div className={className} style={{ background: acc.logo ? "#111" : `linear-gradient(135deg, ${acc.theme.primary}, ${acc.theme.secondary})`, ...style }}>
      {acc.logo ? <img src={acc.logo} alt="" referrerPolicy="no-referrer" /> : (acc.name || "?").trim().charAt(0).toUpperCase()}
    </div>
  );
}
