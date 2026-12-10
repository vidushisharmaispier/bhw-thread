import React, { useMemo, useRef } from "react";
import { useStore, activeAcc } from "../../store.js";
import { compileThread, renderBBCode } from "../../lib/core.js";
import Modal from "./Modal.jsx";
import { UserCell, ThreadHead, today } from "../PostChrome.jsx";
import ViewControls, { ViewFrame } from "../ViewControls.jsx";

export default function PreviewModal() {
  const acc = useStore(activeAcc);
  const theme = useStore(s => s.data.previewTheme);
  const st = useStore.getState;
  const scrollRef = useRef(null);
  const html = useMemo(() => renderBBCode(acc.manualBBCode != null ? acc.manualBBCode : compileThread(acc, true).bbcode), [acc]);
  return (
    <Modal title="👁 BHW Preview" className="full" closeOnBackdrop bodyStyle={{ padding: 0, flex: 1, overflow: "hidden" }}
      headRight={<>
        <ViewControls scrollRef={scrollRef} name="preview" />
        <button className="btn btn-sm" onClick={() => st().togglePreviewTheme()}>{theme === "light" ? "🌙 Dark mode" : "☀️ Light mode"}</button>
        <button className="btn btn-sm btn-accent" onClick={() => st().openModal("export")}>Export BBCode</button>
      </>}>
      <div ref={scrollRef} className="preview-full-scroll" onClick={e => { const a = e.target.closest("a"); if (a && !a.closest(".bbWrapper")) e.preventDefault(); }}>
        <ViewFrame scrollRef={scrollRef} name="preview">
        <ThreadHead acc={acc} />
        <article className="bhw-post-card">
          <UserCell acc={acc} />
          <div className="bhw-content-cell">
            <div className="bhw-meta"><span>{today()}</span><span>#1</span></div>
            <div className="bbWrapper" dangerouslySetInnerHTML={{ __html: html || '<span class="hint">Nothing to preview yet.</span>' }} />
            <div className="bhw-post-foot"><span>👍 Like</span><span>💬 Reply</span><span>🔖 Bookmark</span></div>
          </div>
        </article>
        </ViewFrame>
      </div>
    </Modal>
  );
}
