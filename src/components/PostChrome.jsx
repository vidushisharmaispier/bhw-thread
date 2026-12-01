import React from "react";
import { useStore } from "../store.js";
import { Logo } from "./controls.jsx";

export const today = () => new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

export function UserCell({ acc }) {
  const saved = useStore(s => s.data.library.filter(l => l.accountSlot === acc.slot).length);
  return (
    <aside className="bhw-user-cell">
      <Logo acc={acc} className="bhw-avatar" style={{ borderColor: acc.theme.primary }} />
      <div className="bhw-username" style={{ color: acc.theme.primary }}>{acc.name}</div>
      {acc.userTitle && <div className="bhw-usertitle">{acc.userTitle}</div>}
      {acc.rank && <div className="bhw-rank">{acc.rank}</div>}
      <div className="bhw-stats">Threads saved <b>{saved}</b><br />Account <b>#{acc.slot}</b></div>
    </aside>
  );
}

export function ThreadHead({ acc }) {
  return (
    <div className="bhw-thread-head">
      <div className="bhw-crumbs">Forums › <span>Marketplace</span> › <span>SEO</span></div>
      <h1 className="bhw-thread-title"><span className="prefix" style={{ background: acc.theme.primary }}>FOR SALE</span>{acc.threadTitle?.trim() || "Untitled thread"}</h1>
      <div className="bhw-thread-meta">Thread starter <b style={{ color: acc.theme.primary }}>{acc.name}</b> · Start date {today()}</div>
    </div>
  );
}
