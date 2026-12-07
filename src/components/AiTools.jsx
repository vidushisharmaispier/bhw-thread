import { DESIGNS } from "../lib/designs.js";
import React, { useState } from "react";
import { useStore, activeAcc } from "../store.js";
import { normalizeBlock, BLOCK_LABEL, blockSummary } from "../lib/core.js";
import { apiRegenerate } from "../lib/api.js";
import { makeGraphic } from "../lib/pipeline.js";
import { GRAPHIC_KINDS, GRAPHIC_STYLES } from "../lib/graphics.js";
import { readAndCompressImage } from "../lib/core.js";

function ctxFor(acc) {
  const ids = acc.genContext?.serviceIds;
  const services = (ids?.length ? acc.services.filter(s => ids.includes(s.id)) : acc.services).map(({ id, ...s }) => s);
  return { account: { name: acc.name, contact: acc.contact, website: acc.website }, services, instructions: acc.genContext?.instructions || "" };
}

// "Rewrite with AI" for one section
export function RewriteBlock({ b }) {
  const acc = useStore(activeAcc);
  const aiReady = useStore(s => s.aiReady);
  const aiKeyEnv = useStore(s => s.aiInfo?.keyEnv);
  const st = useStore.getState;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (b.type === "image" || b.type === "gallery" || b.type === "spacer" || b.type === "divider") return null;
  const run = async () => {
    if (!acc.services.length) { st().toast(`${acc.name} has no services. Add them on the Accounts page`, { err: true }); return; }
    setBusy(true);
    try {
      const { id, ...block } = b;
      const res = await apiRegenerate({ ...ctxFor(acc), target: "block", block, threadTitle: acc.threadTitle, outline: acc.blocks.map(x => `${BLOCK_LABEL[x.type]}: ${blockSummary(x, acc)}`).slice(0, 30), instructions: [ctxFor(acc).instructions, note].filter(Boolean).join(". ") });
      const nb = normalizeBlock({ ...res.block, type: b.type, id: b.id });
      if (!nb) throw new Error("The AI returned an unusable section");
      st().doc(a => { const i = a.blocks.findIndex(x => x.id === b.id); if (i >= 0) a.blocks[i] = nb; });
      st().toast("Section rewritten. Ctrl+Z to undo");
    } catch (e) { st().toast(e.message, { err: true }); }
    finally { setBusy(false); }
  };
  return (
    <div className="ai-box">
      <div className="f-inline">
        <input className="inp" placeholder="Optional: what to change (e.g. shorter, more urgency)" value={note} onChange={e => setNote(e.target.value)} />
        <button className="btn btn-sm btn-accent" disabled={busy || aiReady === false} onClick={run}>{busy ? "Rewriting…" : "✨ Rewrite"}</button>
      </div>
      {aiReady === false && <div className="hint">AI needs {aiKeyEnv || "GEMINI_API_KEY"} in Vercel.</div>}
    </div>
  );
}

// Regenerate the thread title
export function RegenTitle() {
  const acc = useStore(activeAcc);
  const aiReady = useStore(s => s.aiReady);
  const aiKeyEnv = useStore(s => s.aiInfo?.keyEnv);
  const st = useStore.getState;
  const [busy, setBusy] = useState(false);
  if (!aiReady || !acc.blocks.length) return null;
  return (
    <button className="btn btn-sm btn-ghost" title="Regenerate title with AI" disabled={busy} onClick={async () => {
      setBusy(true);
      try {
        const res = await apiRegenerate({ ...ctxFor(acc), target: "title", threadTitle: acc.threadTitle, outline: acc.blocks.map(x => `${BLOCK_LABEL[x.type]}: ${blockSummary(x, acc)}`).slice(0, 30) });
        st().doc(a => { a.threadTitle = res.threadTitle; });
        st().toast("New title. Ctrl+Z to undo");
      } catch (e) { st().toast(e.message, { err: true }); }
      finally { setBusy(false); }
    }}>{busy ? "…" : "✨"}</button>
  );
}

// Controls for a generated graphic (image block with b.gen)
export function GraphicTools({ b }) {
  const acc = useStore(activeAcc);
  const st = useStore.getState;
  const [busy, setBusy] = useState("");
  const [spec, setSpec] = useState(() => JSON.parse(JSON.stringify(b.gen?.spec || { kind: "banner" })));
  const [kind, setKind] = useState(b.gen?.kind || "banner");
  const [gStyle, setGStyle] = useState(b.gen?.style || acc.style?.graphics || "poster");
  const [samples, setSamples] = useState([]);
  const [look, setLook] = useState(b.gen?.look || "brand");
  const redraw = async (variant, s = spec, styleOverride, lookOverride) => {
    setBusy("Drawing…");
    const useStyle = styleOverride || gStyle;
    const useLook = lookOverride || look;
    try {
      const img = await makeGraphic({ ...s, kind }, acc, variant, { style: useStyle, samples, look: useLook });
      st().updateBlock(b.id, d => { d.localData = img.localData; d.url = img.url; d.useAttach = false; d.attachId = ""; d.gen = { kind, spec: { ...s, kind }, variant, style: useStyle, look: useLook }; }, false);
    } catch (e) { st().toast("Couldn't draw the graphic: " + e.message, { err: true }); }
    finally { setBusy(""); }
  };
  const setField = (k, v) => setSpec(x => ({ ...x, [k]: v }));
  const lines = (k, sub) => (spec[k] || []).map(x => sub ? [x.title || x.name, x.text || x.price, ...(x.items || [])].filter(Boolean).join(" | ") : x).join("\n");
  const setLines = (k, text, sub) => setField(k, text.split("\n").map(l => l.trim()).filter(Boolean).map(l => {
    if (!sub) return l;
    const [a, bb, ...rest] = l.split("|").map(x => x.trim());
    return sub === "tiers" ? { name: a, price: bb || "", items: rest } : { title: a, text: bb || "" };
  }));
  return (
    <div className="ai-box">
      <div className="rep-h" style={{ margin: 0 }}>Graphic: {GRAPHIC_KINDS[kind]?.label}</div>
      <div className="f-inline" style={{ flexWrap: "wrap" }}>
        <button className="btn btn-sm btn-accent" disabled={!!busy} onClick={() => redraw((b.gen?.variant || 0) + 1)}>↻ New layout</button>
        <select className="inp" style={{ width: "auto" }} value={kind} onChange={e => { setKind(e.target.value); }}>
          {Object.entries(GRAPHIC_KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select className="inp" style={{ width: "auto" }} value={gStyle} onChange={e => { setGStyle(e.target.value); redraw(b.gen?.variant || 0, spec, e.target.value); }}>
          {Object.entries(GRAPHIC_STYLES).map(([k, v]) => <option key={k} value={k}>{v.split(" (")[0]}</option>)}
        </select>
        <select className="inp" style={{ width: "auto" }} title="Colours" value={look} onChange={e => { setLook(e.target.value); redraw(b.gen?.variant || 0, spec, null, e.target.value); }}>
          {[["brand", "Brand colours"], ["dark", "Dark"], ["swap", "Swapped colours"], ["ink", "Charcoal"]].map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {busy && <span className="hint">{busy}</span>}
      </div>
      {kind === "proof" && <div className="f-group"><label>Sample screenshots for this graphic</label>
        <input type="file" accept="image/*" multiple style={{ fontSize: 12 }} onChange={async e => { const files = [...e.target.files]; e.target.value = ""; const out = []; for (const f of files) out.push(await readAndCompressImage(f, 1400, 0.9)); setSamples(out.slice(0, 3)); }} />
        {samples.length > 0 && <span className="hint">{samples.length} screenshot(s) ready. Click Redraw.</span>}
      </div>}
      <details className="adv"><summary>Edit graphic text</summary>
        <div className="adv-body">
          {(kind === "banner" || kind === "cta") ? <div className="f-group"><label>Headline</label><input type="text" value={spec.headline || ""} onChange={e => setField("headline", e.target.value)} /></div> : null}
          {(kind === "banner" || kind === "cta") ? <div className="f-group"><label>Subline</label><input type="text" value={spec.subline || ""} onChange={e => setField("subline", e.target.value)} /></div> : null}
          {kind === "banner" && <div className="f-group"><label>Tags (one per line)</label><textarea rows={3} value={(spec.tags || []).join("\n")} onChange={e => setField("tags", e.target.value.split("\n").filter(Boolean))} /></div>}
          {kind === "cta" && <div className="f-group"><label>Button text</label><input type="text" value={spec.button || ""} onChange={e => setField("button", e.target.value)} /></div>}
          {!["banner", "cta", "faq", "proof"].includes(kind) && <div className="f-group"><label>Title</label><input type="text" value={spec.title || ""} onChange={e => setField("title", e.target.value)} /></div>}
          {kind === "features" && <div className="f-group"><label>Items (one per line)</label><textarea rows={6} value={lines("items")} onChange={e => setLines("items", e.target.value)} /></div>}
          {kind === "services" && <div className="f-group"><label>Cards (title | text, one per line)</label><textarea rows={5} value={lines("items", true)} onChange={e => setLines("items", e.target.value, "items")} /></div>}
          {kind === "process" && <div className="f-group"><label>Steps (title | text, one per line)</label><textarea rows={4} value={lines("steps", true)} onChange={e => setLines("steps", e.target.value, "steps")} /></div>}
          {kind === "faq" && <div className="f-group"><label>Questions (question | answer, one per line)</label><textarea rows={4} value={(spec.items || []).map(x => `${x.q} | ${x.a}`).join("\n")} onChange={e => setField("items", e.target.value.split("\n").filter(Boolean).map(l => { const [q, a] = l.split("|").map(x => x.trim()); return { q, a: a || "" }; }))} /></div>}
          {kind === "proof" && <><div className="f-group"><label>Question</label><input type="text" value={spec.question || ""} onChange={e => setField("question", e.target.value)} /></div>
            <div className="f-group"><label>Answer</label><input type="text" value={spec.answer || ""} onChange={e => setField("answer", e.target.value)} /></div></>}
          {kind === "packages" && <div className="f-group"><label>Packages (name | price | item | item…)</label><textarea rows={4} value={lines("tiers", true)} onChange={e => setLines("tiers", e.target.value, "tiers")} /><div className="hint">Use only your real prices.</div></div>}
          <button className="btn btn-sm btn-accent" disabled={!!busy} onClick={() => redraw(b.gen?.variant || 0)}>Redraw with this text</button>
        </div>
      </details>
    </div>
  );
}

// After an AI generation: what improved + originality check
export function GenReport() {
  const lastGen = useStore(s => s.lastGen);
  const [hidden, setHidden] = useState(0);
  if (!lastGen || hidden === lastGen.at) return null;
  return (
    <div className={"notice " + (lastGen.overlaps.length ? "warn" : "ok")} style={{ margin: "0 0 12px", maxWidth: 900, marginInline: "auto", position: "relative" }}>
      <button className="btn btn-xs btn-ghost" style={{ position: "absolute", right: 6, top: 6 }} onClick={() => setHidden(lastGen.at)}>✕</button>
      {lastGen.overlaps.length
        ? <><b>Originality check:</b> {lastGen.overlaps.length} phrase(s) match a competitor thread. Rewrite them before posting: {lastGen.overlaps.slice(0, 5).map((p, i) => <i key={i}>“{p}”{i < Math.min(4, lastGen.overlaps.length - 1) ? ", " : ""}</i>)}</>
        : <><b>Originality check passed:</b> no phrases copied from the competitor threads.</>}
      {lastGen.notes && <div style={{ marginTop: 4 }}><b>What the AI improved:</b> {lastGen.notes}</div>}
      {lastGen.design && DESIGNS[lastGen.design] && <div style={{ marginTop: 4 }}><b>Design:</b> {DESIGNS[lastGen.design].label}. Generate again for a different one.</div>}
    </div>
  );
}
