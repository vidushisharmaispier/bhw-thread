import React, { useState } from "react";
import { useStore, activeAcc } from "../../store.js";
import Modal from "./Modal.jsx";

export default function SaveModal() {
  const acc = useStore(activeAcc);
  const st = useStore.getState;
  const [name, setName] = useState(`${acc.threadTitle || acc.blocks.find(b => b.type === "heading")?.title || "Untitled thread"} (copy)`);
  const [tpl, setTpl] = useState(false);
  const [err, setErr] = useState("");
  const save = async () => {
    if (!acc.blocks.length) { setErr("Nothing to save yet."); return; }
    const res = await st().saveEntry({ asNew: true, name: name.trim() || "Untitled thread", isTemplate: tpl });
    if (res.dbError) { setErr(`Saved on this computer, but the database save failed: ${res.dbError}`); return; }
    st().closeModal();
    st().toast(`Saved "${name}"${res.db ? " ✓" : " on this computer"}`);
  };
  return (
    <Modal title="Save as a new copy" style={{ maxWidth: 480 }}
      footer={<><button className="btn" onClick={() => st().closeModal()}>Cancel</button><div className="r"><button className="btn btn-accent" onClick={save}>Save copy</button></div></>}>
      <div className="f-group"><label>Name</label><input type="text" autoFocus value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === "Enter" && save()} /></div>
      <label className="check"><input type="checkbox" checked={tpl} onChange={e => setTpl(e.target.checked)} /> ★ Mark as reusable template</label>
      {err && <div className="notice err">{err}</div>}
    </Modal>
  );
}
