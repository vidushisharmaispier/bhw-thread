import AiStatus, { AiModelTag } from "../AiStatus.jsx";
import React, { useMemo, useState } from "react";
import { useStore } from "../../store.js";
import { GRAPHIC_KINDS, GRAPHIC_STYLES } from "../../lib/graphics.js";
import { readAndCompressImage } from "../../lib/core.js";
import { generateThread } from "../../lib/pipeline.js";
import { Logo } from "../controls.jsx";
import GenOverlay from "../GenOverlay.jsx";
import { DESIGNS, pickDesign, rememberDesign } from "../../lib/designs.js";

const STYLES = [
  ["auto", "Let the AI choose"], ["bold", "Bold & punchy"], ["premium", "Premium / professional"],
  ["friendly", "Friendly & simple"], ["technical", "Detailed & technical"]
];

export default function Generator() {
  const accounts = useStore(s => s.data.accounts);
  const competitors = useStore(s => s.competitors);
  const aiReady = useStore(s => s.aiReady);
  const st = useStore.getState;
  const [accId, setAccId] = useState("");
  const acc = accounts.find(a => a.id === accId);
  const [svcIds, setSvcIds] = useState([]);
  const analyzed = useMemo(() => competitors.filter(c => c.status === "analyzed"), [competitors]);
  const [compIds, setCompIds] = useState([]);
  const [instructions, setInstructions] = useState("");
  const [style, setStyle] = useState("auto");
  const [kinds, setKinds] = useState(["banner", "features", "packages", "process", "faq", "proof", "cta"]);
  const [gStyle, setGStyle] = useState("");      // "" = account's own style
  const [samples, setSamples] = useState([]);    // your sample / proof screenshots
  const [step, setStep] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [compUrl, setCompUrl] = useState("");   // paste one competitor thread link here
  const [design, setDesign] = useState("auto"); // "auto" = a different design every time
  const [needPaste, setNeedPaste] = useState(null); // BHW blocked automatic reading -> { id, reason }
  const [pasted, setPasted] = useState("");

  const pickAccount = id => { setAccId(id); const a = accounts.find(x => x.id === id); setSvcIds((a?.services || []).map(s => s.id)); };
  const toggle = (arr, set, v) => set(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);

  const run = async () => {
    setErr("");
    if (!acc) { setErr("Choose an account first."); return; }
    const services = acc.services.filter(s => svcIds.includes(s.id));
    if (!services.length) { setErr(`${acc.name} has no services selected. Add services on the Accounts page.`); return; }
    let comps = competitors.filter(c => compIds.includes(c.id));
    setBusy(true); setNeedPaste(null);
    try {
      if (compUrl.trim()) {
        setStep("Reading the competitor thread…");
        try {
          const r = await st().analyzeUrl(compUrl.trim());
          if (!comps.some(c => c.id === r.competitor.id)) comps = [...comps, r.competitor];
        } catch (e) {
          if (e.code === "needs_capture") { setNeedPaste({ id: e.competitorId, reason: e.message }); return; }
          throw e;
        }
      }
      const variant = Math.floor(Math.random() * 1000);
      const chosen = pickDesign(acc.id, design);
      const res = await generateThread({ acc, services, competitors: comps, instructions, style, graphicKinds: kinds, graphicStyle: gStyle || acc.style?.graphics || "poster", samples, variant, design: chosen, onStep: setStep });
      rememberDesign(acc.id, chosen);
      if (st().data.activeAccountId !== acc.id) st().switchAccount(acc.id);
      st().applyAiThread(res, { serviceIds: svcIds, competitorIds: compIds, instructions, style });
      st().toast(`Thread generated with the "${DESIGNS[chosen].label}" design: ${res.blocks.length} sections. Edit anything in the editor`);
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); setStep(""); }
  };

  // BHW blocked automatic reading: use the text the user pasted, then generate
  const usePasted = async () => {
    if (pasted.trim().length < 80) { setErr("Paste the whole first post of the thread (at least a few lines)."); return; }
    setErr(""); setBusy(true); setStep("Reading the competitor thread…");
    try {
      const id = await st().saveCapture({ url: compUrl.trim(), title: "", text: pasted.trim() });
      await st().analyzeCompetitor(id);
      setNeedPaste(null); setPasted("");
    } catch (e) { setErr(e.message); setBusy(false); setStep(""); return; }
    setBusy(false);
    await run();
  };

  // services from the competitor that this account doesn't offer -> warn (no mixing)
  const mismatch = acc && compIds.length && !acc.services.some(s => svcIds.includes(s.id));

  return (
    <div className="page">
      {busy && <GenOverlay acc={acc} step={step} reading={!!compUrl.trim()} />}
      <h1 className="page-title">AI Thread Generator<AiModelTag /></h1>
      <AiStatus />
      <div className="gen-grid">
        <div className="panel-card">
          <div className="gen-step">1 · Account <span className="req">required</span></div>
          <div className="acc-pick">
            {accounts.map(a => (
              <button key={a.id} className={"acc-pick-item" + (a.id === accId ? " on" : "")} onClick={() => pickAccount(a.id)}>
                <Logo acc={a} style={{ width: 34, height: 34, fontSize: 14 }} />
                <div style={{ textAlign: "left", minWidth: 0 }}><div style={{ fontWeight: 800 }}>{a.name}</div><div className="hint">{a.services.length} service(s)</div></div>
              </button>
            ))}
          </div>
          {acc && <>
            <div className="gen-step" style={{ marginTop: 16 }}>2 · Services to promote <span className="hint">(only {acc.name}'s own services)</span></div>
            {!acc.services.length ? <div className="notice warn">No services for {acc.name}. Add them on the Accounts page first.</div> :
              acc.services.map(s => (
                <label key={s.id} className="svc-check">
                  <input type="checkbox" checked={svcIds.includes(s.id)} onChange={() => toggle(svcIds, setSvcIds, s.id)} />
                  <div><b>{s.name}</b><div className="hint">{[s.pricing, s.tat && `TAT ${s.tat}`].filter(Boolean).join(" · ")}</div></div>
                </label>
              ))}
          </>}
        </div>

        <div className="panel-card">
          <div className="gen-step">3 · Beat a competitor <span className="hint">(optional)</span></div>
          <div className="f-group">
            <label>Competitor thread URL</label>
            <input type="url" className="inp" value={compUrl} onChange={e => { setCompUrl(e.target.value); setNeedPaste(null); }} placeholder="https://www.blackhatworld.com/seo/...123456/" />
            <div className="hint">The AI reads this thread, finds what's weak in it, and writes a better, original thread for {acc ? acc.name : "your account"}. It never copies their text or images.</div>
          </div>
          {needPaste && <div className="notice warn" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div><b>BlackHatWorld blocked automatic reading of this thread.</b> Open it, select the first post (the seller's post), copy it and paste it here:</div>
            <textarea rows={6} value={pasted} onChange={e => setPasted(e.target.value)} placeholder="Paste the competitor's first post here…" />
            <div className="f-inline"><button className="btn btn-sm btn-accent" disabled={busy} onClick={usePasted}>Use this text & generate</button>
              <button className="btn btn-sm" onClick={() => { setNeedPaste(null); setCompUrl(""); }}>Skip the competitor</button></div>
          </div>}
          {analyzed.length > 0 && <div className="hint" style={{ margin: "8px 0 4px" }}>Or use threads you analyzed before:</div>}
          {analyzed.map(c => (
              <label key={c.id} className="svc-check">
                <input type="checkbox" checked={compIds.includes(c.id)} onChange={() => toggle(compIds, setCompIds, c.id)} />
                <div style={{ minWidth: 0 }}><b>{c.title || c.url}</b><div className="hint">{c.analysis?.mainService}</div></div>
              </label>
            ))}
          {mismatch ? <div className="notice warn">Select at least one of {acc.name}'s services.</div> : null}

          <div className="gen-step" style={{ marginTop: 16 }}>4 · Instructions & style</div>
          <div className="f-group"><textarea rows={3} value={instructions} onChange={e => setInstructions(e.target.value)} placeholder="e.g. focus on the monthly rental, mention the 10% discount, keep it short, add an FAQ" /></div>
          <div className="row-2" style={{ marginTop: 8 }}>
            <div className="f-group"><label>Writing style</label>
              <select value={style} onChange={e => setStyle(e.target.value)}>{STYLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </div>
            <div className="f-group"><label>Design</label>
              <select value={design} onChange={e => setDesign(e.target.value)}>
                <option value="auto">Different every time</option>
                {Object.entries(DESIGNS).map(([k, d]) => <option key={k} value={k}>{d.label}</option>)}
              </select>
            </div>
          </div>

          <div className="gen-step" style={{ marginTop: 16 }}>5 · Graphics <span className="hint">(drawn free with {acc ? acc.name + "'s" : "the account's"} logo & colors)</span></div>
          <div className="f-group" style={{ marginBottom: 8 }}><label>Graphic style</label>
            <select value={gStyle} onChange={e => setGStyle(e.target.value)}>
              <option value="">Account default{acc ? ` (${GRAPHIC_STYLES[acc.style?.graphics || "poster"].split(" (")[0]})` : ""}</option>
              {Object.entries(GRAPHIC_STYLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="kind-grid">
            {Object.entries(GRAPHIC_KINDS).map(([k, v]) => (
              <label key={k} className="check" title={k === "proof" && !samples.length ? "Upload sample screenshots below to use this" : ""} style={k === "proof" && !samples.length ? { opacity: .5 } : undefined}>
                <input type="checkbox" checked={kinds.includes(k)} onChange={() => toggle(kinds, setKinds, k)} />{v.label}
              </label>
            ))}
          </div>
          <div className="f-group" style={{ marginTop: 10 }}><label>Sample / proof screenshots <span className="hint">your own results, reports or work samples (up to 3)</span></label>
            <input type="file" accept="image/*" multiple style={{ fontSize: 12 }} onChange={async e => {
              const files = [...e.target.files]; e.target.value = "";
              const out = []; for (const f of files) out.push(await readAndCompressImage(f, 1400, 0.9));
              setSamples(x => [...x, ...out].slice(0, 3));
            }} />
            <div className="prev-thumbs">{samples.map((src, i) => <div className="prev-thumb-item" key={i}><img src={src} alt="" /><button onClick={() => setSamples(x => x.filter((_, k) => k !== i))}>✕</button></div>)}</div>
          </div>
          {acc && !(acc.mascots || []).length && <div className="hint" style={{ marginTop: 6 }}>Tip: upload {acc.name}'s mascot in Branding for the full poster look.</div>}
        </div>
      </div>

      {err && <div className="notice err" style={{ marginTop: 12 }}>{err}</div>}
      <div className="gen-go">
        {busy && <span className="hint"><span className="spinner" style={{ color: "var(--ui-accent)" }} /> {step}</span>}
        <button className="btn btn-accent" style={{ padding: "11px 22px", fontSize: 14 }} disabled={busy || !acc || aiReady === false} onClick={run}>
          {busy ? "Generating…" : "✨ Generate Thread with AI"}
        </button>
      </div>
    </div>
  );
}
