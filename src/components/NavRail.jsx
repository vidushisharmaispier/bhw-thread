import React from "react";
import { useStore } from "../store.js";

const ITEMS = [
  ["dashboard", "▦", "Dashboard"],
  ["research", "⌕", "Research"],
  ["generator", "✨", "Generator"],
  ["accounts", "◉", "Accounts"],
  ["builder", "✎", "Builder"],
  ["saved", "☰", "Saved"]
];

export default function NavRail() {
  const view = useStore(s => s.view);
  const setView = useStore(s => s.setView);
  return (
    <nav className="nav-rail">
      {ITEMS.map(([k, ic, label]) => (
        <button key={k} className={"nav-item" + (view === k ? " on" : "")} onClick={() => setView(k)} title={label}>
          <span className="nav-ic">{ic}</span><span className="nav-lbl">{label}</span>
        </button>
      ))}
    </nav>
  );
}
