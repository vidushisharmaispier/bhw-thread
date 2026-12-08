import React, { useEffect, useRef, useState } from "react";
import { useStore } from "../../store.js";
import { createService, normalizeService } from "../../lib/core.js";
import { Logo } from "../controls.jsx";

const FIELDS = [
  ["name", "Service name", "input"],
  ["pricing", "Pricing / packages", "input"],
  ["offering", "What's offered", "textarea"],
  ["features", "Features / package contents (one per line)", "textarea"],
  ["description", "Description", "textarea"],
  ["audience", "Target audience", "input"],
  ["discount", "Discount", "input"],
  ["tat", "Delivery time (TAT)", "input"],
  ["threadUrl", "Your BHW thread for this service", "input"]
];

function ServiceEditor({ acc, svc, onDone }) {
  const updateAccount = useStore(s => s.updateAccount);
  const [d, setD] = useState({ ...svc });
  const save = () => {
    updateAccount(acc.id, a => {
      const i = a.services.findIndex(x => x.id === svc.id);
      const clean = normalizeService(d);
      if (i >= 0) a.services[i] = clean; else a.services.push(clean);
    });
    useStore.getState().toast(`Saved "${d.name}" for ${acc.name}`);
    onDone();
  };
  return (
    <div className="sub-card" style={{ background: "#fff" }}>
      <div className="row-2">
        {FIELDS.map(([k, label, type]) => (
          <div key={k} className="f-group" style={type === "textarea" ? { gridColumn: "span 2" } : undefined}>
            <label>{label}</label>
            {type === "textarea"
              ? <textarea rows={k === "features" ? 5 : 3} value={d[k]} onChange={e => setD({ ...d, [k]: e.target.value })} />
              : <input type="text" value={d[k]} onChange={e => setD({ ...d, [k]: e.target.value })} />}
          </div>
        ))}
      </div>
      <div className="f-inline" style={{ justifyContent: "flex-end" }}>
        <button className="btn btn-sm" onClick={onDone}>Cancel</button>
        <button className="btn btn-sm btn-accent" onClick={save}>Save service</button>
      </div>
    </div>
  );
}

function AccountPanel({ acc, canRemove }) {
  const st = useStore.getState;
  const [editing, setEditing] = useState(null); // service id or "new"
  const [draftNew] = useState(() => createService());
  return (
    <section className="acc-panel">
      <div className="acc-panel-head">
        <Logo acc={acc} style={{ width: 48, height: 48, fontSize: 18 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 800, fontSize: 16 }}>{acc.name}</div>
          <div className="hint">{acc.rank}{acc.contact ? ` · ${acc.contact}` : ""}</div>
          <div style={{ display: "flex", gap: 4, marginTop: 5 }}>{["primary", "secondary", "accent"].map(k => <span key={k} className="dot" style={{ background: acc.theme[k], width: 13, height: 13 }} title={acc.theme[k]} />)}</div>
        </div>
        <div className="f-inline" style={{ alignSelf: "flex-start" }}>
          <button className="btn btn-sm" onClick={() => st().openModal("branding", acc.id)}>Edit branding</button>
          {canRemove && <button className="btn btn-sm btn-ghost acc-remove" title={`Remove ${acc.name}`} aria-label={`Remove ${acc.name}`} onClick={() => {
            const n = st().data.library.filter(e => e.accountSlot === acc.slot).length;
            if (confirm(`Remove the account "${acc.name}"?\n\nIts branding and ${acc.services.length} service(s) are removed.${n ? ` Its ${n} saved thread(s) stay in Saved threads.` : ""}`)) st().removeAccount(acc.id);
          }}>Remove</button>}
        </div>
      </div>
      <div className="f-sec" style={{ marginTop: 4 }}>Services ({acc.services.length})</div>
      {!acc.services.length && editing !== "new" && <div className="notice warn">No services yet. The AI won't write threads for this account until you add at least one.</div>}
      {acc.services.map(svc => editing === svc.id
        ? <ServiceEditor key={svc.id} acc={acc} svc={svc} onDone={() => setEditing(null)} />
        : (
          <div key={svc.id} className="svc-row">
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 700 }}>{svc.name}</div>
              <div className="hint">{[svc.pricing, svc.tat && `TAT: ${svc.tat}`, svc.discount].filter(Boolean).join(" · ")}</div>
              {svc.offering && <div className="svc-offer">{svc.offering}</div>}
              {svc.threadUrl && <a className="hint" href={svc.threadUrl} target="_blank" rel="noopener noreferrer">Your BHW thread ↗</a>}
            </div>
            <div className="f-inline" style={{ alignSelf: "flex-start" }}>
              <button className="btn btn-xs" onClick={() => setEditing(svc.id)}>Edit</button>
              <button className="btn btn-xs btn-danger" onClick={() => {
                if (!confirm(`Delete the service "${svc.name}" from ${acc.name}?`)) return;
                st().updateAccount(acc.id, a => { a.services = a.services.filter(x => x.id !== svc.id); });
              }}>✕</button>
            </div>
          </div>
        ))}
      {editing === "new"
        ? <ServiceEditor acc={acc} svc={draftNew} onDone={() => setEditing(null)} />
        : <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setEditing("new")}>＋ Add service</button>}
    </section>
  );
}

function AddAccount({ onDone }) {
  const [name, setName] = useState("");
  const [rank, setRank] = useState("");
  const ref = useRef(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const add = e => {
    e.preventDefault();
    const acc = useStore.getState().addAccount({ name, rank });
    if (!acc) return;
    onDone();
    useStore.getState().openModal("branding", acc.id);
  };
  return (
    <form className="sub-card add-acc" onSubmit={add}>
      <div style={{ fontWeight: 800, marginBottom: 8 }}>New BHW account</div>
      <div className="row-2">
        <div className="f-group">
          <label htmlFor="new-acc-name">Account name (your BHW username)</label>
          <input id="new-acc-name" ref={ref} type="text" value={name} maxLength={60} placeholder="e.g. NovaReach" onChange={e => setName(e.target.value)} required />
        </div>
        <div className="f-group">
          <label htmlFor="new-acc-rank">Rank <span className="hint">(optional)</span></label>
          <input id="new-acc-rank" type="text" value={rank} maxLength={40} placeholder="Jr. VIP" onChange={e => setRank(e.target.value)} />
        </div>
      </div>
      <div className="hint" style={{ marginBottom: 8 }}>Next you'll set its logo and colours, then add its services below.</div>
      <div className="f-inline" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn btn-sm" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn btn-sm btn-accent" disabled={!name.trim()}>Add account</button>
      </div>
    </form>
  );
}

export default function Accounts() {
  const accounts = useStore(s => s.data.accounts);
  const [adding, setAdding] = useState(false);
  return (
    <div className="page">
      <div className="page-head-row">
        <h1 className="page-title">Accounts <span className="hint" style={{ fontSize: 14, fontWeight: 600 }}>({accounts.length})</span></h1>
        {!adding && <button className="btn btn-accent" onClick={() => setAdding(true)}>＋ Add account</button>}
      </div>
      <p className="hint" style={{ marginTop: -6, marginBottom: 16 }}>Each account's services and branding. The AI generator only uses the services listed under the account you pick, so services never mix between accounts.</p>
      {adding && <AddAccount onDone={() => setAdding(false)} />}
      <div className="acc-panels">{accounts.map(a => <AccountPanel key={a.id} acc={a} canRemove={accounts.length > 1} />)}</div>
    </div>
  );
}
