import AiStatus, { AiModelTag } from "../AiStatus.jsx";
import React, { useEffect, useRef, useState } from "react";
import { useStore } from "../../store.js";
import { bookmarkletSource, parsePastedCapture } from "../../lib/research.js";

const STATUS = {
  pending: ["muted", "Not analyzed"], analyzing: ["warn", "Analyzing…"], analyzed: ["ok", "Analyzed"],
  failed: ["err", "Failed"], needs_capture: ["warn", "Needs capture"]
};

function List({ title, items }) {
  if (!items || (Array.isArray(items) && !items.length)) return null;
  return (
    <div className="rep-sec">
      <div className="rep-h">{title}</div>
      {Array.isArray(items) ? <ul>{items.map((x, i) => <li key={i}>{typeof x === "string" ? x : x.section ? <><b>{x.section}</b> — {x.purpose}</> : x.name ? <><b>{x.name}</b> {x.price} {x.includes && `· ${x.includes}`}</> : JSON.stringify(x)}</li>)}</ul> : <p>{items}</p>}
    </div>
  );
}

export function Report({ c }) {
  const a = c.analysis || {};
  return (
    <div className="report">
      <div className="rep-top">
        <div><div className="rep-title">{c.title || a.title || c.url}</div><a className="hint" href={c.url} target="_blank" rel="noopener noreferrer">{c.url} ↗</a></div>
      </div>
      <div className="rep-grid">
        <List title="Main service" items={a.mainService} />
        <List title="Presentation" items={a.presentation} />
        <List title="Features" items={a.features} />
        <List title="Pricing & packages" items={a.pricing} />
        <List title="Unique selling points" items={a.usps} />
        <List title="Promotional techniques" items={a.promotionalTechniques} />
        <List title="Thread structure" items={a.structure} />
        <List title="Heading hierarchy" items={a.headingHierarchy} />
        <List title="BBCode formatting" items={a.bbcodePatterns} />
        <List title="Image placement" items={a.imagePlacement} />
        <List title="Banner" items={a.banner ? `${a.banner.present ? "Yes" : "No"}${a.banner.dimensions ? ` · ${a.banner.dimensions}` : ""}${a.banner.style ? ` · ${a.banner.style}` : ""}` : null} />
        <List title="CTA placement" items={a.ctaPlacement} />
        <List title="Strengths" items={a.strengths} />
        <List title="Weaknesses" items={a.weaknesses} />
        <List title="How your thread can beat it" items={a.ideasToBeatIt} />
      </div>
    </div>
  );
}

function Modal({ title, onClose, children, footer, wide }) {
  return (
    <div className="modal-backdrop open" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className={"modal-box" + (wide ? " wide" : "")}>
        <div className="modal-head"><h3>{title}</h3><button className="btn btn-sm" onClick={onClose}>✕</button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export default function Research() {
  const competitors = useStore(s => s.competitors);
  const aiReady = useStore(s => s.aiReady);
  const st = useStore.getState;
  const [urls, setUrls] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState({});
  const [report, setReport] = useState(null);
  const [paste, setPaste] = useState(null);     // {id?|null, text, url}
  const [edit, setEdit] = useState(null);       // {id, url}
  const bmRef = useRef(null);
  const appUrl = window.location.origin + window.location.pathname.replace(/\/$/, "");
  useEffect(() => { if (bmRef.current) bmRef.current.setAttribute("href", bookmarkletSource(appUrl)); }, [appUrl]);

  const add = async () => {
    if (!urls.trim()) return;
    const r = await st().addCompetitorUrls(urls);
    setUrls("");
    setMsg(r.skipped.length
      ? ["warn", `Added ${r.added.length}. Skipped ${r.skipped.length}: ${r.skipped.map(x => `${x.url} (${x.reason})`).join("; ")}`]
      : ["ok", `Added ${r.added.length} URL(s). Click Analyze on each.`]);
  };
  const analyze = async c => {
    setBusy(b => ({ ...b, [c.id]: true }));
    try {
      const r = await st().analyzeCompetitor(c.id);
      if (r?.needsCapture) setMsg(["warn", `${r.reason}. Open the thread and click the "Send to Builder" bookmark, or use Paste content.`]);
      else setMsg(["ok", "Analysis ready. Click Report to read it."]);
    } catch (e) { setMsg(["err", e.message]); }
    finally { setBusy(b => ({ ...b, [c.id]: false })); }
  };
  const savePaste = async () => {
    const data = parsePastedCapture(paste.text);
    if (!data.text && !data.html) { setMsg(["err", "Paste the thread content first."]); return; }
    try {
      const target = paste.id ? competitors.find(x => x.id === paste.id) : null;
      const id = await st().saveCapture({ ...data, url: data.url || target?.url || paste.url || "", title: data.title || paste.title || target?.title || "" });
      setPaste(null);
      await analyze({ id });
    } catch (e) { setMsg(["err", e.message]); }
  };

  return (
    <div className="page">
      <h1 className="page-title">Competitor Research<AiModelTag /></h1>
      <AiStatus extra="You can still add URLs and capture threads now." />
      <div className="research-top">
        <div className="panel-card" style={{ flex: 2 }}>
          <div className="f-group"><label>Competitor thread URLs (one per line)</label>
            <textarea rows={3} value={urls} onChange={e => setUrls(e.target.value)} placeholder="https://www.blackhatworld.com/seo/....1234567/" />
          </div>
          <div className="f-inline" style={{ marginTop: 8 }}>
            <button className="btn btn-accent" onClick={add}>＋ Add URLs</button>
            <button className="btn" onClick={() => setPaste({ id: null, text: "", url: "", title: "" })}>Paste content</button>
          </div>
        </div>
        <div className="panel-card" style={{ flex: 1.3 }}>
          <div className="rep-h" style={{ marginTop: 0 }}>If a thread can't be read automatically</div>
          <p className="hint" style={{ margin: "4px 0 10px" }}>Analyze first tries to read the thread itself (through Gemini, since BlackHatWorld blocks servers). If that fails, drag this button to your bookmarks bar once, open the thread and click it. The thread is sent here and analyzed.</p>
          <a ref={bmRef} className="bookmarklet" onClick={e => { e.preventDefault(); alert("Drag this button to your bookmarks bar (don't click it here)."); }}>⇪ Send to BHW Builder</a>
        </div>
      </div>
      {msg && <div className={"notice " + msg[0]} style={{ margin: "12px 0" }}>{msg[1]}</div>}

      {!competitors.length ? <div className="hint" style={{ marginTop: 16 }}>No competitor threads yet.</div> : (
        <table className="data-table" style={{ marginTop: 14 }}>
          <thead><tr><th>Thread</th><th>Status</th><th>Added</th><th /></tr></thead>
          <tbody>
            {competitors.map(c => {
              const [k, l] = STATUS[c.status] || STATUS.pending;
              const working = busy[c.id] || c.status === "analyzing";
              return (
                <tr key={c.id}>
                  <td style={{ maxWidth: 520 }}>
                    <div style={{ fontWeight: 700 }}>{c.title || "(title appears after analysis)"}</div>
                    <a className="hint" href={c.url.startsWith("http") ? c.url : undefined} target="_blank" rel="noopener noreferrer" style={{ wordBreak: "break-all" }}>{c.url}</a>
                    {c.error && <div className="hint" style={{ color: "#b45309" }}>{c.error}</div>}
                  </td>
                  <td><span className={"badge " + (k === "err" ? "warn" : k)}>{working ? "Analyzing…" : l}</span></td>
                  <td className="hint">{c.created_at ? new Date(c.created_at).toLocaleDateString() : ""}</td>
                  <td><div className="f-inline" style={{ justifyContent: "flex-end", flexWrap: "wrap" }}>
                    {c.status === "analyzed" && <button className="btn btn-xs btn-accent" onClick={() => setReport(c)}>Report</button>}
                    <button className="btn btn-xs" disabled={working || aiReady === false} onClick={() => analyze(c)}>{c.status === "analyzed" ? "Re-analyze" : c.status === "failed" ? "Retry" : "Analyze"}</button>
                    <button className="btn btn-xs" onClick={() => setPaste({ id: c.id, text: "", url: c.url, title: c.title || "" })}>Paste content</button>
                    {c.site !== "manual" && <button className="btn btn-xs" onClick={() => setEdit({ id: c.id, url: c.url })}>Edit</button>}
                    <button className="btn btn-xs btn-danger" onClick={() => { if (confirm("Delete this competitor URL and its report?")) st().deleteCompetitor(c.id); }}>✕</button>
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {report && <Modal title="Competitor analysis" wide onClose={() => setReport(null)}
        footer={<><span className="hint">Used for research only. Generated threads never copy this wording.</span><div className="r"><button className="btn btn-accent" onClick={() => { setReport(null); st().setView("generator"); }}>Use in AI Generator →</button></div></>}>
        <Report c={report} />
      </Modal>}
      {paste && <Modal title="Paste competitor thread content" wide onClose={() => setPaste(null)}
        footer={<><span className="hint">Accepts the copied capture, the thread text, its HTML or BBCode.</span><div className="r"><button className="btn" onClick={() => setPaste(null)}>Cancel</button><button className="btn btn-accent" onClick={savePaste} disabled={aiReady === false}>Save & analyze</button></div></>}>
        {!paste.id && <div className="row-2">
          <div className="f-group"><label>Thread URL (optional)</label><input type="text" value={paste.url} onChange={e => setPaste({ ...paste, url: e.target.value })} /></div>
          <div className="f-group"><label>Thread title</label><input type="text" value={paste.title} onChange={e => setPaste({ ...paste, title: e.target.value })} /></div>
        </div>}
        <div className="f-group"><label>Content</label><textarea className="mono" rows={14} value={paste.text} onChange={e => setPaste({ ...paste, text: e.target.value })} placeholder="Open the thread, select the first post (Ctrl+A inside it) and paste here, or paste what the bookmark copied." /></div>
      </Modal>}
      {edit && <Modal title="Edit URL" onClose={() => setEdit(null)}
        footer={<><span /><div className="r"><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn btn-accent" onClick={async () => {
          try { await st().updateCompetitor(edit.id, { url: edit.url, status: "pending", raw_content: null, analysis: null, title: null, error: null }); setEdit(null); }
          catch (e) { alert(e.message); }
        }}>Save</button></div></>}>
        <div className="f-group"><label>URL</label><input type="text" value={edit.url} onChange={e => setEdit({ ...edit, url: e.target.value })} /></div>
        <div className="hint">Changing the URL clears its old report.</div>
      </Modal>}
    </div>
  );
}
