import React, { useState } from "react";
import { useStore, activeAcc, imageRefs } from "../../store.js";
import { exportBBCode, compileThread, createBlockData, imgSrcFor, imgStatus } from "../../lib/core.js";
import { storageReady } from "../../lib/supabase.js";
import { StatusBadge } from "../controls.jsx";
import Modal from "./Modal.jsx";

const slug = s => (s || "thread").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "thread";

function ImagesList({ acc }) {
  const st = useStore.getState;
  const refs = imageRefs(acc);
  const [busy, setBusy] = useState(false);
  if (!refs.length) return null;
  const needs = refs.filter(r => imgStatus(r.item) === "local").length;
  const setUrl = (r, v) => st().updateBlock(r.blockId, d => {
    const it = r.where === "self" ? d : r.where === "image" ? d.image : d.items[r.where];
    it.url = v;
  });
  return (
    <details className="adv" open={needs > 0}>
      <summary>Images ({refs.length}){needs ? `: ${needs} need a hosted link` : ": all ready"}</summary>
      <div style={{ marginTop: 8, padding: "0 11px 11px" }}>
        {needs > 0 && storageReady && (
          <button className="btn btn-sm btn-accent btn-block" style={{ marginBottom: 8 }} disabled={busy}
            onClick={async () => { setBusy(true); const n = await st().uploadLocalImages(); setBusy(false); if (n) st().toast(`${n} image(s) uploaded. Links are set`); }}>
            {busy ? "Uploading…" : `☁ Upload ${needs} image(s) and get links`}
          </button>
        )}
        {refs.map((r, i) => {
          const src = imgSrcFor(r.item);
          return (
            <div className="img-row" key={i}>
              {src ? <img src={src} referrerPolicy="no-referrer" alt="" /> : <div className="imgsrc-thumb">🖼</div>}
              <div className="meta">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 4, alignItems: "center" }}>
                  <b style={{ fontSize: 11.5 }}>{r.label}</b><StatusBadge item={r.item} />
                </div>
                <input className="inp" type="text" placeholder="Hosted image URL" value={r.item.url || ""} onChange={e => setUrl(r, e.target.value.trim())} />
              </div>
            </div>
          );
        })}
      </div>
    </details>
  );
}

export default function ExportModal() {
  const acc = useStore(activeAcc);
  const st = useStore.getState;
  const exp = exportBBCode(acc);
  const [text, setText] = useState(exp.bbcode);
  const local = imageRefs(acc).filter(r => imgStatus(r.item) === "local").length;
  const manual = acc.manualBBCode != null;

  const warnings = [];
  if (manual) warnings.push(["warn", <>You're exporting your <b>manually edited BBCode</b>. Changes made in the editor since then are not included. Use "Regenerate from design" to rebuild it.</>]);
  if (local && !manual) warnings.push(["warn", <><b>{local} image(s) only exist in this browser.</b> They're exported as REPLACE-WITH-HOSTED-URL placeholders. Paste a link for each below{storageReady ? ", or upload them to get links" : ""}.</>]);
  if (!acc.threadTitle?.trim()) warnings.push(["info", "No thread title yet. Add one at the top of the editor."]);
  if (text.length > 25000) warnings.push(["warn", "This is over 25,000 characters. XenForo's default limit is 25,000, so BHW may reject it. Solid headings use fewer characters than gradient ones."]);
  if (!warnings.length) warnings.push(["ok", "✓ Ready to paste into BHW. In the thread editor, switch to BBCode mode with the [ ] button, then paste."]);

  const copy = (t, msg) => navigator.clipboard.writeText(t).then(() => st().toast(msg));
  const download = () => {
    const blob = new Blob([(acc.threadTitle ? `TITLE: ${acc.threadTitle}\n\n` : "") + text], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${slug(acc.threadTitle || acc.name)}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  return (
    <Modal title="⬇ Export XenForo 2 BBCode" className="wide" style={{ height: "92vh" }} bodyStyle={{ flex: 1 }}
      headRight={<span className="hint">{text.length.toLocaleString()} characters</span>}
      footer={<>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn btn-sm" onClick={() => { st().setManual(null); setText(compileThread(useStore.getState().data.accounts.find(a => a.id === acc.id)).bbcode); }}>↺ Regenerate from design</button>
          <button className="btn btn-sm" onClick={() => {
            if (!confirm("Replace all sections with one Custom BBCode section containing this BBCode? (Ctrl+Z to undo)")) return;
            const b = createBlockData("custom", { name: "Edited BBCode", bbcode: text });
            st().doc((a, s) => { a.blocks = [b]; a.manualBBCode = null; s.selectedId = b.id; }); st().closeModal();
          }}>Make it a section</button>
          <button className="btn btn-sm" onClick={() => { const same = text === compileThread(acc).bbcode; st().setManual(same ? null : text); st().toast(same ? "No changes from the design" : "Edits saved. Exports will use your edited BBCode"); }}>Save edits</button>
        </div>
        <div className="r">
          <button className="btn" onClick={download}>⬇ Download .txt</button>
          <button className="btn btn-accent" onClick={() => copy(text, "BBCode copied. Paste it into BHW")}>📋 Copy BBCode</button>
        </div>
      </>}>
      {warnings.map(([k, w], i) => <div key={i} className={"notice " + k}>{w}</div>)}
      <ImagesList acc={acc} />
      <div className="f-group"><label>Thread title</label>
        <div className="f-inline"><input type="text" className="inp" readOnly value={acc.threadTitle || ""} /><button className="btn btn-sm" onClick={() => copy(acc.threadTitle || "", "Title copied")}>Copy title</button></div>
      </div>
      <div className="hint">You can edit the BBCode below, then <b>Save edits</b> to keep them as the final export, or <b>Make it a section</b> to bring them back into the editor.</div>
      <textarea id="export-textarea" spellCheck={false} value={text} onChange={e => setText(e.target.value)} />
    </Modal>
  );
}
