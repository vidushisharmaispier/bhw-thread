import React from "react";
import { useStore } from "../../store.js";

export default function Modal({ title, className = "", style, headRight, footer, children, closeOnBackdrop, bodyStyle }) {
  const close = useStore(s => s.closeModal);
  return (
    <div className="modal-backdrop open" onClick={e => { if (closeOnBackdrop && e.target === e.currentTarget) close(); }}>
      <div className={"modal-box " + className} style={style}>
        <div className="modal-head">
          <h3>{title}</h3>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>{headRight}<button className="btn btn-sm" onClick={close}>✕</button></div>
        </div>
        <div className="modal-body" style={bodyStyle}>{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}
