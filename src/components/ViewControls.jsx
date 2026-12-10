import React, { useEffect } from "react";
import { useStore } from "../store.js";

// Zoom levels and screen sizes for looking at the post (Builder canvas and Preview).
export const ZOOMS = [0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
export const DEVICES = {
  desktop: { label: "Desktop", icon: "🖥", width: null, hint: "Full width, like BHW on a computer" },
  tablet: { label: "Tablet", icon: "▭", width: 768, hint: "768 px wide, like BHW on a tablet" },
  mobile: { label: "Mobile", icon: "📱", width: 390, hint: "390 px wide, like BHW on a phone" }
};

export const clampZoom = z => Math.min(2, Math.max(0.5, Math.round(z * 100) / 100));
export function stepZoom(z, dir) {
  if (dir > 0) return ZOOMS.find(v => v > z + 0.001) ?? 2;
  return [...ZOOMS].reverse().find(v => v < z - 0.001) ?? 0.5;
}

// Zoom that makes the post fit the width of its scroll area (never above 100%)
export function fitFor(el, device) {
  if (!el) return 1;
  const cs = getComputedStyle(el);
  const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
  const postW = (DEVICES[device] || DEVICES.desktop).width || 900;
  const avail = el.clientWidth - pad - 4;
  return avail > 0 ? clampZoom(Math.min(1, Math.floor((avail / postW) * 100) / 100)) : 1;
}
export const useZoom = name => useStore(s => (s.postView.fit ? (s.fitZoom[name] ?? 1) : s.postView.zoom));

// The post at the chosen size and zoom. Children = the post card.
export function ViewFrame({ children, scrollRef, name = "canvas" }) {
  const { device } = useStore(s => s.postView);
  const zoom = useZoom(name);
  const dev = DEVICES[device] || DEVICES.desktop;
  // follow the window: with "Fit" on, the post shrinks to the space between the side panels
  useEffect(() => {
    const el = scrollRef?.current;
    if (!el) return;
    const upd = () => useStore.getState().setFitZoom(name, fitFor(el, useStore.getState().postView.device));
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollRef, device, name]);
  // Ctrl + mouse wheel (or a trackpad pinch) over the post zooms it
  useEffect(() => {
    const el = scrollRef?.current;
    if (!el) return;
    const onWheel = e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const st = useStore.getState();
      const cur = st.postView.fit ? (st.fitZoom[name] ?? 1) : st.postView.zoom;
      st.setZoom(clampZoom(cur * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [scrollRef, name]);
  return (
    <div className={"vp-frame vp-" + device} style={{ zoom, width: (dev.width || 900) + "px" }}>
      {dev.width && <div className="vp-label">{dev.icon} {dev.label} · {dev.width}px</div>}
      {children}
    </div>
  );
}

export default function ViewControls({ scrollRef, compact = false, name = "canvas" }) {
  const { device, fit: fitOn } = useStore(s => s.postView);
  const zoom = useZoom(name);
  const st = useStore.getState;
  const fit = () => {
    if (scrollRef?.current) st().setFitZoom(name, fitFor(scrollRef.current, device));
    st().setFit(!fitOn);
  };
  return (
    <div className="view-ctrls" role="toolbar" aria-label="View size and zoom">
      <div className="seg vp-seg" role="group" aria-label="Screen size">
        {Object.entries(DEVICES).map(([k, d]) => (
          <button key={k} className={device === k ? "on" : ""} aria-pressed={device === k} title={d.hint} onClick={() => st().setDevice(k)}>
            <span aria-hidden="true">{d.icon}</span>{!compact && <span className="vp-txt">{d.label}</span>}
          </button>
        ))}
      </div>
      <div className="zoom-ctrls" role="group" aria-label="Zoom">
        <button className="btn btn-xs" title="Zoom out (Ctrl + scroll)" aria-label="Zoom out" disabled={zoom <= 0.5} onClick={() => st().setZoom(stepZoom(zoom, -1))}>−</button>
        <button className="btn btn-xs zoom-val" title="Reset to 100%" onClick={() => st().setZoom(1)}>{Math.round(zoom * 100)}%</button>
        <button className="btn btn-xs" title="Zoom in (Ctrl + scroll)" aria-label="Zoom in" disabled={zoom >= 2} onClick={() => st().setZoom(stepZoom(zoom, 1))}>+</button>
        <button className={"btn btn-xs" + (fitOn ? " btn-accent" : "")} aria-pressed={fitOn} title={fitOn ? "Fit is on: the post follows the window size. Click to turn off" : "Fit the post to the window (keeps fitting when the window changes)"} onClick={fit}>Fit</button>
      </div>
    </div>
  );
}
