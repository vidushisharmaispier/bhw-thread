import React, { useEffect, useState } from "react";
import { useStore } from "../../store.js";
import { dbReady, dbCompetitorCounts } from "../../lib/supabase.js";
import { Logo } from "../controls.jsx";

function Stat({ label, value, hint }) {
  return (
    <div className="stat-card">
      <div className="stat-val">{value}</div>
      <div className="stat-lbl">{label}</div>
      {hint && <div className="hint" style={{ marginTop: 4 }}>{hint}</div>}
    </div>
  );
}

export default function Dashboard() {
  const accounts = useStore(s => s.data.accounts);
  const library = useStore(s => s.data.library);
  const st = useStore.getState;
  const [comp, setComp] = useState(null);
  const [compErr, setCompErr] = useState("");
  useEffect(() => {
    if (!dbReady) return;
    dbCompetitorCounts().then(setComp).catch(e => setCompErr(e.message));
  }, []);
  const generated = library.filter(e => e.status === "generated").length;
  const drafts = library.filter(e => e.status !== "generated").length;
  const recent = [...library].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, 6);
  return (
    <div className="page">
      <h1 className="page-title">Dashboard</h1>
      <div className="stat-grid">
        <Stat label="Competitor URLs" value={comp ? comp.total : "—"} hint={compErr || (!dbReady ? "Needs the database" : null)} />
        <Stat label="Analyzed threads" value={comp ? comp.analyzed : "—"} />
        <Stat label="Generated threads" value={generated} />
        <Stat label="Saved drafts" value={drafts} />
      </div>

      <h2 className="page-sub">Accounts</h2>
      <div className="acc-grid">
        {accounts.map(a => (
          <div key={a.id} className="acc-card" onClick={() => st().setView("accounts")}>
            <Logo acc={a} style={{ width: 40, height: 40, fontSize: 16 }} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 800 }}>{a.name}</div>
              <div className="hint">{a.services.length} service{a.services.length === 1 ? "" : "s"} · {library.filter(l => l.accountSlot === a.slot).length} saved threads</div>
            </div>
            <div style={{ display: "flex", gap: 3 }}>{["primary", "secondary", "accent"].map(k => <span key={k} className="dot" style={{ background: a.theme[k], width: 10, height: 10 }} />)}</div>
          </div>
        ))}
      </div>

      <h2 className="page-sub">Recently saved</h2>
      {!recent.length ? <div className="hint">Nothing saved yet. Build a thread in the Builder and press Save.</div> : (
        <table className="data-table"><tbody>
          {recent.map(e => (
            <tr key={e.id} onClick={() => st().openFromLibrary(e.id)} style={{ cursor: "pointer" }}>
              <td style={{ fontWeight: 700 }}>{e.title}</td>
              <td>{e.accountName}</td>
              <td><span className={"badge " + (e.status === "generated" ? "ok" : "muted")}>{e.status}</span></td>
              <td className="hint">{new Date(e.updatedAt).toLocaleString()}</td>
            </tr>
          ))}
        </tbody></table>
      )}
    </div>
  );
}
