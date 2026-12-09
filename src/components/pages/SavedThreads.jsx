import React, { useEffect, useState } from "react";
import { pathFor } from "../../lib/router.js";
import { useStore } from "../../store.js";
import { Logo } from "../controls.jsx";

const SIZES = [10, 20, 50, 100];
const readSize = () => { try { const n = Number(localStorage.getItem("bhw.savedPageSize")); return SIZES.includes(n) ? n : 20; } catch { return 20; } };

// 1 … 4 5 [6] 7 8 … 20
function pageList(cur, pages) {
  const set = new Set([1, pages, cur - 2, cur - 1, cur, cur + 1, cur + 2].filter(n => n >= 1 && n <= pages));
  const out = [];
  [...set].sort((a, b) => a - b).forEach((n, i, arr) => { if (i && n - arr[i - 1] > 1) out.push("…" + n); out.push(n); });
  return out;
}

export default function SavedThreads() {
  const library = useStore(s => s.data.library);
  const accounts = useStore(s => s.data.accounts);
  const st = useStore.getState;
  const [acc, setAcc] = useState("all");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(readSize);
  useEffect(() => setPage(1), [acc, status, q, size]);
  let items = [...library].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  if (acc !== "all") items = items.filter(e => String(e.accountSlot) === acc);
  if (status === "templates") items = items.filter(e => e.isTemplate);
  else if (status !== "all") items = items.filter(e => e.status === status);
  if (q.trim()) items = items.filter(e => (e.title + " " + e.threadTitle).toLowerCase().includes(q.trim().toLowerCase()));
  const pages = Math.max(1, Math.ceil(items.length / size));
  const cur = Math.min(page, pages);
  const from = (cur - 1) * size;
  const shown = items.slice(from, from + size);
  const go = n => { setPage(n); document.querySelector(".page")?.scrollIntoView({ block: "start" }); };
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
            {shown.map(e => {
              const a = accounts.find(x => x.slot === e.accountSlot);
              return (
                <tr key={e.id}>
                  <td><a href={pathFor("builder", e.id)} title="Open · Ctrl+click opens it in a new tab" style={{ fontWeight: 700, color: "var(--ui-text)" }} onClick={ev => { if (ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.button !== 0) return; ev.preventDefault(); st().openFromLibrary(e.id); }}>{e.isTemplate ? "★ " : ""}{e.title}</a>
                    {e.threadTitle && e.threadTitle !== e.title && <div className="hint">{e.threadTitle}</div>}</td>
                  <td><div className="f-inline">{a && <Logo acc={a} style={{ width: 22, height: 22, fontSize: 10 }} />}{e.accountName}</div></td>
                  <td><span className={"badge " + (e.status === "generated" ? "ok" : "muted")}>{e.status === "generated" ? "AI generated" : "Draft"}</span></td>
                  <td>{e.blocks.length}</td>
                  <td className="hint">{new Date(e.createdAt).toLocaleDateString()}</td>
                  <td className="hint">{new Date(e.updatedAt).toLocaleString()}</td>
                  <td><div className="f-inline" style={{ justifyContent: "flex-end" }}>
                    <button className="btn btn-xs" onClick={() => st().openFromLibrary(e.id)}>Edit</button>
                    <button className="btn btn-xs" title="Copy this thread's link" aria-label={`Copy link to ${e.title}`} onClick={() => navigator.clipboard.writeText(window.location.origin + pathFor("builder", e.id)).then(() => st().toast("Thread link copied"))}>🔗</button>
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
      {items.length > 0 && (
        <div className="table-pager">
          <span className="hint">Showing {from + 1}–{from + shown.length} of {items.length}</span>
          {pages > 1 && (
            <div className="pg-nums">
              <button className="btn btn-xs" disabled={cur <= 1} onClick={() => go(cur - 1)} aria-label="Previous page">‹ Prev</button>
              {pageList(cur, pages).map(n => typeof n === "string"
                ? <span key={n} className="pg-gap">…</span>
                : <button key={n} className={"btn btn-xs" + (n === cur ? " on" : "")} aria-current={n === cur ? "page" : undefined} onClick={() => go(n)}>{n}</button>)}
              <button className="btn btn-xs" disabled={cur >= pages} onClick={() => go(cur + 1)} aria-label="Next page">Next ›</button>
            </div>
          )}
          <label className="hint pg-size">Rows per page{" "}
            <select className="inp" value={size} onChange={e => { const n = Number(e.target.value); setSize(n); try { localStorage.setItem("bhw.savedPageSize", String(n)); } catch {} }}>
              {SIZES.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
