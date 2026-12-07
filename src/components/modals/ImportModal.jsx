import React, { useMemo, useState } from "react";
import Modal from "./Modal.jsx";
import { useStore, activeAcc } from "../../store.js";
import { bbcodeToBlocks } from "../../lib/bbimport.js";
import { BLOCK_LABEL } from "../../lib/core.js";

// Paste any BBCode (your old thread, a template, an exported thread) and get normal editable sections
export default function ImportModal() {
  const st = useStore.getState;
  const acc = useStore(activeAcc);
  const [text, setText] = useState("");
  const preview = useMemo(() => { try { return bbcodeToBlocks(text); } catch { return []; } }, [text]);
  const counts = preview.reduce((m, b) => (m[b.type] = (m[b.type] || 0) + 1, m), {});
  const go = mode => { if (st().importBBCode(text, mode)) st().closeModal(); };
  return (
    <Modal title="📋 Paste BBCode" className="wide"
      footer={<>
        <span className="hint">{preview.length ? `${preview.length} sections: ${Object.entries(counts).map(([t, n]) => `${n} ${BLOCK_LABEL[t] || t}`).join(", ")}` : "Paste BBCode above"}</span>
        <div className="r">
          {acc.blocks.length > 0 && <button className="btn" disabled={!preview.length} onClick={() => { if (confirm("Replace the whole thread with the pasted BBCode? (Ctrl+Z to undo)")) go("replace"); }}>Replace this thread</button>}
          <button className="btn btn-accent" disabled={!preview.length} onClick={() => go("insert")}>{acc.blocks.length ? "Add as editable sections" : "Import as editable sections"}</button>
        </div>
      </>}>
      <div className="hint" style={{ marginBottom: 8 }}>
        Paste a whole thread or part of one. Headings, text, images, tables, lists, spoilers, quotes and buttons become normal sections you can edit, move and restyle.
        Anything unusual (videos, complex tables) is kept as a raw BBCode section. Tip: you can also just press <b>Ctrl+V</b> on the editor.
      </div>
      <textarea autoFocus rows={16} spellCheck={false} style={{ width: "100%", fontFamily: "var(--mono, monospace)", fontSize: 12 }}
        value={text} onChange={e => setText(e.target.value)} placeholder="[CENTER][SIZE=7][B]Your thread…[/B][/SIZE][/CENTER]" />
    </Modal>
  );
}
