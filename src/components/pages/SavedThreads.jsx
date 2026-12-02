import React, { useState } from "react";
import { useStore } from "../../store.js";
import { Logo } from "../controls.jsx";

export default function SavedThreads() {
  const library = useStore(s => s.data.library);
  const accounts = useStore(s => s.data.accounts);
  const st = useStore.getState;
  const [acc, setAcc] = useState("all");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  let items = [...library].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  if (acc !== "all") items = items.filter(e => String(e.accountSlot) === acc);
  if (status === "templates") items = items.filter(e => e.isTemplate);
  else if (status !== "all") items = items.filter(e => e.status === status);
  if (q.trim()) items = items.filter(e => (e.title + " " + e.threadTitle).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="page">
      <h1 className="page-title">Saved threads</h1>
      <div className="f-inline" style={{ marginBottom: 12, flexWrap: "wrap" }}>
        <input className="inp" style={{ maxWidth: 280 }} placeholder="Search…" value={q} onChange={e => setQ(e.target.value)} />
        <select className="inp" style={{ maxWidth: 200 }} value={acc} onChange={e => setAcc(e.target.value)}>
          <option value="all">All accounts</option>
          {accounts.map(a => <option key={a.slot} value={a.slot}>{a.name}</option>)}
        </select>
        <div className="seg" style={{ width: 340 }}>
          {[["all", "All"], ["draft", "Drafts"], ["generated", "AI generated"], ["templates", "★ Templates"]].map(([k, l]) =>
            <button key={k} className={status === k ? "on" : ""} onClick={() => setStatus(k)}>{l}</button>)}
        </div>
      </div>
      {!items.length ? <div className="hint">{library.length ? "Nothing matches these filters." : "No saved threads yet."}</div> : (
        <table className="data-table">
          <thead><tr><th>Thread</th><th>Account</th><th>Type</th><th>Sections</th><th>Created</th><th>Updated</th><th /></tr></thead>
          <tbody>
            {items.map(e => {
              const a = accounts.find(x => x.slot === e.accountSlot);
              return (
                <tr key={e.id}>
                  <td><a href="#" style={{ fontWeight: 700, color: "var(--ui-text)" }} onClick={ev => { ev.preventDefault(); st().openFromLibrary(e.id); }}>{e.isTemplate ? "★ " : ""}{e.title}</a>
                    {e.threadTitle && e.threadTitle !== e.title && <div className="hint">{e.threadTitle}</div>}</td>
                  <td><div className="f-inline">{a && <Logo acc={a} style={{ width: 22, height: 22, fontSize: 10 }} />}{e.accountName}</div></td>
                  <td><span className={"badge " + (e.status === "generated" ? "ok" : "muted")}>{e.status === "generated" ? "AI generated" : "Draft"}</span></td>
                  <td>{e.blocks.length}</td>
                  <td className="hint">{new Date(e.createdAt).toLocaleDateString()}</td>
                  <td className="hint">{new Date(e.updatedAt).toLocaleString()}</td>
                  <td><div className="f-inline" style={{ justifyContent: "flex-end" }}>
                    <button className="btn btn-xs" onClick={() => st().openFromLibrary(e.id)}>Edit</button>
                    <button className="btn btn-xs" onClick={() => st().duplicateLibEntry(e.id)}>Duplicate</button>
                    <button className="btn btn-xs" title={e.isTemplate ? "Unmark template" : "Mark as template"} onClick={() => st().toggleTemplate(e.id)}>{e.isTemplate ? "★" : "☆"}</button>
                    <button className="btn btn-xs btn-danger" onClick={() => { if (confirm(`Delete "${e.title}"? This can't be undone.`)) st().deleteLibEntry(e.id); }}>✕</button>
                  </div></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
