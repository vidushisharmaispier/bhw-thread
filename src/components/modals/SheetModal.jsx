import React, { useState } from "react";
import { useStore } from "../../store.js";
import { SHEET_FIELDS, sheetCsvUrl, parseDelimited, prepareSheet, parseNameUrlList, normalizeImageUrl, isHex, fixHex, XF_FONTS } from "../../lib/core.js";
import Modal from "./Modal.jsx";

export default function SheetModal() {
  const accounts = useStore(s => s.data.accounts);
  const savedUrl = useStore(s => s.data.sheetUrl);
  const st = useStore.getState;
  const [url, setUrl] = useState(savedUrl || "");
  const [paste, setPaste] = useState("");
  const [msg, setMsg] = useState(null);
  const [sheet, setSheet] = useState(null);

  const load = text => {
    const d = parseNameUrlList(text) || prepareSheet(parseDelimited(text));
    d.targets = d.rows.map((r, i) => {
      const nm = (r[d.map.indexOf("name")] || "").toLowerCase();
      const m = accounts.find(a => a.name.toLowerCase() === nm);
      return m ? m.slot : (i < 4 ? i + 1 : 0);
    });
    setSheet(d);
    setMsg(["ok", `Loaded ${d.rows.length} row(s).`]);
  };
  const fetchSheet = async () => {
    const csv = sheetCsvUrl(url);
    if (!csv) { setMsg(["err", "That doesn't look like a Google Sheets link. It should contain /spreadsheets/d/…"]); return; }
    setMsg(["info", "Fetching sheet…"]);
    try {
      const res = await fetch(csv);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      if (/<html/i.test(text.slice(0, 300))) throw new Error("Google returned a sign-in page. The sheet isn't shared publicly");
      st().setSheetUrl(url);
      load(text);
    } catch (e) { setMsg(["err", `Couldn't read the sheet: ${e.message}. Share it as "Anyone with the link (Viewer)", or paste the cells below.`]); }
  };
  const apply = () => {
    let n = 0;
    sheet.rows.forEach((r, ri) => {
      const acc = accounts.find(a => a.slot === sheet.targets[ri]);
      if (!acc) return;
      st().updateAccount(acc.id, a => {
        sheet.map.forEach((field, ci) => {
          const v = (r[ci] || "").trim();
          if (!field || !v) return;
          if (field === "name") a.name = v;
          else if (field === "logo") a.logo = normalizeImageUrl(v);
          else if (["primary", "secondary", "accent"].includes(field)) { if (isHex(v)) a.theme[field] = fixHex(v); }
          else if (field === "colors") (v.match(/#?[0-9a-f]{6}\b/gi) || []).slice(0, 3).forEach((c, i) => { a.theme[["primary", "secondary", "accent"][i]] = fixHex(c); });
          else if (field === "font") { const f = XF_FONTS.find(x => v.toLowerCase().includes(x.toLowerCase())); if (f) a.style.headingFont = f; }
          else if (field === "prevUrls") a.prevUrls = (v.match(/https?:\/\/\S+/g) || [v]).join("\n");
          else a[field] = v;
        });
      });
      n++;
    });
    st().closeModal();
    st().toast(`Updated ${n} account(s) from your sheet`);
  };

  return (
    <Modal title="📄 Import accounts from Google Sheet" className="wide"
      footer={<><span /><div className="r"><button className="btn" onClick={() => st().closeModal()}>Close</button><button className="btn btn-accent" disabled={!sheet} onClick={apply}>Apply to my accounts</button></div></>}>
      <div className="notice info">The sheet must be shared as <b>"Anyone with the link can view"</b>. One row per account works best. Only account details are updated. Your threads are kept.</div>
      <div className="f-group"><label>Google Sheet link</label>
        <div className="f-inline"><input type="text" className="inp" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" /><button className="btn btn-accent" onClick={fetchSheet}>Fetch</button></div>
      </div>
      <details>
        <summary className="hint" style={{ cursor: "pointer" }}>Or paste the cells / CSV</summary>
        <div className="f-group" style={{ marginTop: 8 }}>
          <textarea className="mono" style={{ minHeight: 90 }} value={paste} onChange={e => setPaste(e.target.value)} />
          <button className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => { try { load(paste); } catch (e) { setMsg(["err", e.message]); } }}>Read pasted data</button>
        </div>
      </details>
      {msg && <div className={"notice " + msg[0]}>{msg[1]}</div>}
      {sheet && (
        <div className="sheet-table">
          <table><tbody>
            <tr><th>→ Account</th>{sheet.headers.map((h, i) => (
              <th key={i}><div>{h}</div>
                <select value={sheet.map[i] || ""} onChange={e => setSheet(s => ({ ...s, map: s.map.map((m, k) => k === i ? e.target.value : m) }))}>
                  {SHEET_FIELDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select></th>))}</tr>
            {sheet.rows.map((r, ri) => (
              <tr key={ri}>
                <td><select value={sheet.targets[ri]} onChange={e => setSheet(s => ({ ...s, targets: s.targets.map((t, k) => k === ri ? Number(e.target.value) : t) }))}>
                  <option value={0}>skip</option>{accounts.map(a => <option key={a.slot} value={a.slot}>#{a.slot} {a.name}</option>)}
                </select></td>
                {sheet.headers.map((_, ci) => <td key={ci} title={r[ci] || ""}>{r[ci] || ""}</td>)}
              </tr>
            ))}
          </tbody></table>
        </div>
      )}
    </Modal>
  );
}
