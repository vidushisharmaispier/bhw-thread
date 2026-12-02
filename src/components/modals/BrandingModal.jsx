import React, { useState } from "react";
import { useStore } from "../../store.js";
import {
  PRESET_THEMES, XF_FONTS, DIVIDER_STYLES, CTA_STYLES, clone, brandingOf, readAndCompressImage, normalizeImageUrl,
  analyzeImagesForPalette, analyzeBBCodeStyle, hexToRgb, isHex, fixHex
} from "../../lib/core.js";
import { Logo } from "../controls.jsx";
import { GRAPHIC_STYLES } from "../../lib/graphics.js";
import Modal from "./Modal.jsx";

const opts = o => o.map(([v, l]) => <option key={v} value={v}>{l}</option>);

export default function BrandingModal() {
  const accounts = useStore(s => s.data.accounts);
  const activeId = useStore(s => s.modalArg || s.data.activeAccountId);
  const st = useStore.getState;
  const [editId, setEditId] = useState(activeId);
  const load = id => { const a = accounts.find(x => x.id === id); return clone({ ...brandingOf(a), prevImages: a.prevImages || [], mascots: a.mascots || [] }); };
  const [t, setT] = useState(() => load(activeId));
  const [analysis, setAnalysis] = useState(null);
  const [status, setStatus] = useState("");

  const pick = id => { setEditId(id); setT(load(id)); setAnalysis(null); setStatus(""); };
  const upd = fn => setT(x => { const y = clone(x); fn(y); return y; });
  const field = k => e => upd(y => { y[k] = e.target.value; });
  const sty = (k, conv = v => v) => e => upd(y => { y.style[k] = conv(e.target.value); });
  const setColors = arr => upd(y => ["primary", "secondary", "accent"].forEach((k, i) => { if (arr[i]) y.theme[k] = fixHex(arr[i]); }));

  const analyze = async () => {
    setStatus("Analyzing…");
    const srcs = [t.logo, ...t.prevImages].filter(Boolean);
    const pal = srcs.length ? await analyzeImagesForPalette(srcs) : { colors: [], analyzed: 0, blocked: 0 };
    const bb = analyzeBBCodeStyle(t.prevBBCode);
    const colors = [];
    [...bb.colors, ...pal.colors].forEach(c => { if (colors.length < 3 && !colors.some(x => { const a = hexToRgb(x), b = hexToRgb(c); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 70; })) colors.push(c); });
    if (!colors.length && !bb.notes.length) { setStatus("Nothing to analyze. Add a logo, screenshots or previous thread BBCode."); setAnalysis(null); return; }
    setAnalysis({ colors, bb, pal }); setStatus("Done");
  };
  const applyAnalysis = () => {
    const { colors, bb } = analysis;
    upd(y => {
      ["primary", "secondary", "accent"].forEach((k, i) => { if (colors[i]) y.theme[k] = colors[i]; });
      if (bb.headingFont && XF_FONTS.includes(bb.headingFont)) y.style.headingFont = bb.headingFont;
      if (bb.bodyFont && XF_FONTS.includes(bb.bodyFont)) y.style.bodyFont = bb.bodyFont;
      if (bb.gradient !== null) y.style.gradient = bb.gradient;
      ["divider", "cta", "pricingLayout", "featuresLayout", "bodySize"].forEach(k => { if (bb[k]) y.style[k] = bb[k]; });
    });
    st().toast("Detected branding applied. Press Save to keep it");
  };
  const save = () => {
    st().updateAccount(editId, a => { Object.assign(a, clone(t)); });
    st().closeModal();
    st().toast(`${t.name} branding saved`);
  };

  return (
    <Modal title="🎨 Account Branding" className="wide"
      footer={<><span className="hint">Branding is saved per account and applied automatically when you switch.</span>
        <div className="r"><button className="btn" onClick={() => st().closeModal()}>Cancel</button><button className="btn btn-accent" onClick={save}>Save branding</button></div></>}>
      <div className="acc-tabs">
        {accounts.map(a => <button key={a.id} className={"acc-tab" + (a.id === editId ? " on" : "")} onClick={() => pick(a.id)}><Logo acc={a} />{a.name}</button>)}
      </div>
      <div className="row-3">
        <div className="f-group"><label>Account name / BHW username</label><input type="text" value={t.name} onChange={field("name")} /></div>
        <div className="f-group"><label>Rank badge</label><input type="text" value={t.rank || ""} onChange={field("rank")} placeholder="Jr. VIP" /></div>
        <div className="f-group"><label>User title</label><input type="text" value={t.userTitle || ""} onChange={field("userTitle")} /></div>
      </div>
      <div className="row-2">
        <div className="f-group"><label>Logo</label>
          <div className="imgsrc-top">
            <div className="imgsrc-thumb">{t.logo ? <img src={t.logo} alt="" referrerPolicy="no-referrer" /> : "?"}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 5, flex: 1 }}>
              <div className="f-inline">
                <label className="btn btn-sm file-btn">⬆ Upload<input type="file" accept="image/*" onChange={async e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { const d = await readAndCompressImage(f, 400, 0.9); upd(y => { y.logo = d; }); } }} /></label>
                <button className="btn btn-sm btn-danger" onClick={() => upd(y => { y.logo = ""; })}>Remove</button>
              </div>
              <input type="text" className="inp" placeholder="…or logo image URL" value={t.logo && !t.logo.startsWith("data:") ? t.logo : ""} onChange={e => upd(y => { y.logo = normalizeImageUrl(e.target.value); })} />
            </div>
          </div>
        </div>
        <div className="f-group">
          <label>Default contact line (used by AI + buttons)</label><input type="text" value={t.contact || ""} onChange={field("contact")} placeholder="Telegram: @handle" />
          <label style={{ marginTop: 4 }}>Website</label><input type="text" value={t.website || ""} onChange={field("website")} placeholder="https://..." />
        </div>
      </div>

      <div className="f-sec">Color theme</div>
      <div className="color-presets">
        {PRESET_THEMES.map(p => <button key={p.name} className="swatch-chip" onClick={() => setColors([p.primary, p.secondary, p.accent])}>
          <span className="dot" style={{ background: p.primary }} /><span className="dot" style={{ background: p.secondary }} /><span className="dot" style={{ background: p.accent }} />{p.name}</button>)}
      </div>
      <div className="row-3">
        {["primary", "secondary", "accent"].map(k => (
          <div className="f-group" key={k}><label>{k[0].toUpperCase() + k.slice(1)}</label>
            <div className="f-inline">
              <input type="color" style={{ height: 32, width: 44, cursor: "pointer", border: "none", background: "none" }} value={t.theme[k]} onChange={e => upd(y => { y.theme[k] = e.target.value.toUpperCase(); })} />
              <input type="text" className="inp mono" value={t.theme[k]} onChange={e => { const v = e.target.value; if (isHex(v)) upd(y => { y.theme[k] = fixHex(v); }); }} />
            </div>
          </div>
        ))}
      </div>

      <div className="f-sec">Thread graphics</div>
      <div className="row-2">
        <div className="f-group"><label>Graphic style</label>
          <select value={t.style.graphics || "poster"} onChange={sty("graphics")}>{opts(Object.entries(GRAPHIC_STYLES))}</select>
        </div>
        <div className="f-group"><label>Mascot / character images <span className="hint">transparent PNG works best (up to 6 poses)</span></label>
          <input type="file" accept="image/png,image/webp,image/*" multiple style={{ fontSize: 12 }} onChange={async e => {
            const files = [...e.target.files]; e.target.value = "";
            const out = []; for (const f of files) out.push(await readAndCompressImage(f, 900, 0.92));
            upd(y => { y.mascots = [...(y.mascots || []), ...out].slice(0, 6); });
          }} />
        </div>
      </div>
      <div className="prev-thumbs">{(t.mascots || []).map((src, i) => <div className="prev-thumb-item" key={i}><img src={src} alt="" style={{ objectFit: "contain", background: "repeating-conic-gradient(#eee 0 25%, #fff 0 50%) 0 0/12px 12px" }} /><button onClick={() => upd(y => { y.mascots.splice(i, 1); })}>✕</button></div>)}</div>
      {!(t.mascots || []).length && <div className="hint">No mascot yet: posters use the logo as a badge. Upload your character (pointing, holding a mug…) for the full poster look.</div>}

      <div className="f-sec">Typography & layout style</div>
      <div className="row-3">
        <div className="f-group"><label>Heading font</label><select value={t.style.headingFont} onChange={sty("headingFont")}>{opts(XF_FONTS.map(f => [f, f]))}</select></div>
        <div className="f-group"><label>Body font</label><select value={t.style.bodyFont} onChange={sty("bodyFont")}>{opts(XF_FONTS.map(f => [f, f]))}</select></div>
        <div className="f-group"><label>Body size</label><select value={t.style.bodySize} onChange={sty("bodySize")}>{opts([["3", "3 (small)"], ["4", "4 (normal)"], ["5", "5 (large)"]])}</select></div>
      </div>
      <div className="row-3">
        <div className="f-group"><label>Divider style</label><select value={t.style.divider} onChange={sty("divider")}>{opts(Object.entries(DIVIDER_STYLES))}</select></div>
        <div className="f-group"><label>Button / CTA style</label><select value={t.style.cta} onChange={sty("cta")}>{opts(Object.entries(CTA_STYLES))}</select></div>
        <div className="f-group"><label>Headings</label><select value={t.style.gradient ? "1" : "0"} onChange={sty("gradient", v => v === "1")}>{opts([["1", "Gradient (3 colors)"], ["0", "Solid primary"]])}</select></div>
      </div>
      <div className="row-2">
        <div className="f-group"><label>Pricing layout</label><select value={t.style.pricingLayout} onChange={sty("pricingLayout")}>{opts([["columns", "Side-by-side columns"], ["stacked", "Stacked rows"]])}</select></div>
        <div className="f-group"><label>Feature layout</label><select value={t.style.featuresLayout} onChange={sty("featuresLayout")}>{opts([["grid", "2-column grid"], ["spec", "Spec sheet"], ["numbered", "Numbered"], ["list", "Simple list"]])}</select></div>
      </div>

      <div className="f-sec">Previous threads (for style analysis)</div>
      <div className="f-group"><label>Previous BHW thread URLs (one per line)</label><textarea value={t.prevUrls || ""} onChange={field("prevUrls")} /></div>
      <div className="f-group"><label>Previous thread BBCode (optional; colors, fonts and layout are read from it)</label><textarea className="mono" style={{ minHeight: 80 }} value={t.prevBBCode || ""} onChange={field("prevBBCode")} /></div>
      <div className="f-group"><label>Previous thread screenshots</label>
        <input type="file" accept="image/*" multiple style={{ fontSize: 12 }} onChange={async e => { const files = [...e.target.files]; e.target.value = ""; const out = []; for (const f of files) out.push(await readAndCompressImage(f, 700, 0.8)); upd(y => { y.prevImages.push(...out); }); }} />
        <div className="prev-thumbs">{t.prevImages.map((src, i) => <div className="prev-thumb-item" key={i}><img src={src} alt="" /><button onClick={() => upd(y => { y.prevImages.splice(i, 1); })}>✕</button></div>)}</div>
      </div>
      <div className="f-inline"><button className="btn" onClick={analyze}>🔍 Analyze logo + previous threads</button><span className="hint">{status}</span></div>
      {analysis && (
        <div className="analysis-box visible">
          {analysis.colors.length > 0 && <div className="analysis-row"><b>Colors:</b>{analysis.colors.map(c => <span key={c} className="big-dot" style={{ background: c }} title={c} />)}<span className="mono hint">{analysis.colors.join("  ")}</span></div>}
          {analysis.bb.notes.length > 0 && <div className="analysis-row">{analysis.bb.notes.join(" · ")}</div>}
          {analysis.pal.blocked > 0 && <div className="hint">{analysis.pal.blocked} image(s) couldn't be read (the host blocks it). Upload the file instead.</div>}
          <div><button className="btn btn-sm btn-accent" onClick={applyAnalysis}>Apply detected branding</button></div>
        </div>
      )}
      <div className="f-group"><label>Notes (tone, things to always mention; passed to AI)</label><textarea style={{ minHeight: 50 }} value={t.notes || ""} onChange={field("notes")} /></div>
    </Modal>
  );
}
