import React, { useState } from "react";
import { useStore, activeAcc } from "../../store.js";
import { localGenerate, formImages, readAndCompressImage } from "../../lib/core.js";
import { apiGenerate } from "../../lib/ai.js";
import Modal from "./Modal.jsx";

const EMPTY = { name: "", title: "", desc: "", features: "", pricing: "", audience: "", website: "", contact: "", imgUrls: "", extra: "", style: "account", mode: "replace" };

export default function AIModal() {
  const acc = useStore(activeAcc);
  const ai = useStore(s => s.data.ai);
  const variant = useStore(s => s.aiVariant);
  const st = useStore.getState;
  const [f, setF] = useState(() => ({ ...EMPTY, contact: acc.contact || "", website: acc.website || "", ...(acc.lastForm || {}) }));
  const [images, setImages] = useState([]);
  const aiReady = useStore(s => s.aiReady);
  const aiInfo = useStore(s => s.aiInfo);
  const [provider, setProvider] = useState(ai.provider === "server" ? "server" : "local");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));

  const addFiles = async e => { const files = [...e.target.files]; e.target.value = ""; const out = []; for (const x of files) out.push({ localData: await readAndCompressImage(x) }); setImages(i => [...i, ...out]); };

  const run = async (forceLocal = false) => {
    if (!f.name.trim() || !f.desc.trim()) { setErr("Please fill in the service name and description."); return; }
    const p = forceLocal ? "local" : provider;
    st().setAi(a => { a.provider = p; delete a.keys; delete a.models; });
    setBusy(true); setErr("");
    try {
      const imgs = formImages(images, f.imgUrls);
      const out = p === "local" ? localGenerate(f, acc, imgs, variant) : await apiGenerate(f, acc, imgs);
      st().applyGenerated(out, f.mode, f);
      st().closeModal();
      st().toast(`Thread generated: ${out.blocks.length} sections. Click any section to edit it`);
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  return (
    <Modal title={`✨ AI Thread Generator · ${acc.name}`} className="wide"
      footer={<>
        <button className="btn btn-sm" onClick={() => { setF({ ...EMPTY }); setImages([]); }}>Clear form</button>
        <div className="r">
          <button className="btn" onClick={() => st().closeModal()}>Cancel</button>
          <button className="btn btn-accent" disabled={busy} onClick={() => run()}>{busy ? <><span className="spinner" /> Generating…</> : "⚡ Generate & open in editor"}</button>
        </div>
      </>}>
      <div className="row-2">
        <div className="f-group"><label>Service / product name *</label><input type="text" autoFocus value={f.name} onChange={set("name")} placeholder="e.g. Telegram Ads Account Setup & Approval" /></div>
        <div className="f-group"><label>Thread title (optional)</label><input type="text" value={f.title} onChange={set("title")} placeholder="Auto-generated from the name if empty" /></div>
      </div>
      <div className="f-group"><label>Service description * <span className="hint">facts only. The generator won't invent claims</span></label><textarea style={{ minHeight: 80 }} value={f.desc} onChange={set("desc")} placeholder="What you deliver, how it works, what makes it different." /></div>
      <div className="row-2">
        <div className="f-group"><label>Features & benefits <span className="hint">one per line · "Title: detail" makes a service box</span></label><textarea style={{ minHeight: 110 }} value={f.features} onChange={set("features")} placeholder={"Manual setup by our team\nAd approval: we prepare creatives that pass review"} /></div>
        <div className="f-group"><label>Pricing & packages <span className="hint">Name - Price - included items</span></label><textarea style={{ minHeight: 110 }} value={f.pricing} onChange={set("pricing")} placeholder={"Starter - $49 - 1 account, Basic setup\nPro - $99 - 3 accounts, Priority support"} /></div>
      </div>
      <div className="row-3">
        <div className="f-group"><label>Target audience</label><input type="text" value={f.audience} onChange={set("audience")} placeholder="Media buyers, agencies" /></div>
        <div className="f-group"><label>Website</label><input type="text" value={f.website} onChange={set("website")} placeholder="https://..." /></div>
        <div className="f-group"><label>Contact details</label><input type="text" value={f.contact} onChange={set("contact")} placeholder="Telegram: @handle" /></div>
      </div>
      <div className="f-group">
        <label>Images & screenshots <span className="hint">upload or paste URLs (one per line). The first image becomes the banner.</span></label>
        <div className="f-inline" style={{ alignItems: "flex-start" }}>
          <label className="btn btn-sm file-btn">⬆ Upload images<input type="file" accept="image/*" multiple onChange={addFiles} /></label>
          <textarea className="mono" style={{ minHeight: 40 }} value={f.imgUrls} onChange={set("imgUrls")} placeholder="https://i.imgur.com/....png" />
        </div>
        <div className="prev-thumbs">{images.map((im, i) => <div className="prev-thumb-item" key={i}><img src={im.localData} alt="" /><button onClick={() => setImages(x => x.filter((_, k) => k !== i))}>✕</button></div>)}</div>
      </div>
      <div className="f-group"><label>Additional instructions</label><input type="text" value={f.extra} onChange={set("extra")} placeholder="e.g. punchy tone, stacked pricing, no comparison table" /></div>
      <div className="row-3">
        <div className="f-group"><label>Design style</label>
          <select value={f.style} onChange={set("style")}><option value="account">Use account branding</option><option value="bold">Bold & vibrant</option><option value="clean">Clean & minimal</option><option value="premium">Premium / luxury</option></select></div>
        <div className="f-group"><label>When generated</label>
          <select value={f.mode} onChange={set("mode")}><option value="replace">Replace current thread</option><option value="append">Add below current thread</option></select></div>
        <div className="f-group"><label>Engine</label>
          <select value={provider} onChange={e => setProvider(e.target.value)}><option value="local">Built-in generator (offline)</option><option value="server" disabled={aiReady === false}>AI on server{aiInfo ? ` (${aiInfo.label} · ${aiInfo.model})` : ""}{aiReady === false ? " · not set up" : ""}</option></select></div>
      </div>
      {provider === "server" && <div className="hint" style={{ marginBottom: 8 }}>Uses the AI key set on the server (Vercel). No key is entered or stored in this browser.</div>}
      {err && <div className="notice err">{err}{provider !== "local" && <div style={{ marginTop: 6 }}><button className="btn btn-sm" onClick={() => run(true)}>Use the built-in generator instead</button></div>}</div>}
    </Modal>
  );
}
