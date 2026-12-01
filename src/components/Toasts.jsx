import React from "react";
import { useStore } from "../store.js";

export default function Toasts() {
  const toasts = useStore(s => s.toasts);
  const dismiss = useStore(s => s.dismissToast);
  return (
    <div className="toast-wrap">
      {toasts.map(t => (
        <div key={t.id} className={"toast" + (t.err ? " err" : "")}>
          {t.msg}
          {t.action && <button className="tact" onClick={() => { dismiss(t.id); t.action.fn(); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
