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

// The post at the chosen size and zoom. Children = the post card.
export function ViewFrame({ children, scrollRef }) {
  const { zoom, device } = useStore(s => s.postView);
  const dev = DEVICES[device] || DEVICES.desktop;
  // Ctrl + mouse wheel (or a trackpad pinch) over the post zooms it
  useEffect(() => {
    const el = scrollRef?.current;
    if (!el) return;
    const onWheel = e => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const st = useStore.getState();
      st.setZoom(clampZoom(st.postView.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [scrollRef]);
  return (
    <div className={"vp-frame vp-" + device} style={{ zoom, width: (dev.width || 900) + "px" }}>
      {dev.width && <div className="vp-label">{dev.icon} {dev.label} · {dev.width}px</div>}
      {children}
    </div>
  );
}

export default function ViewControls({ scrollRef, compact = false }) {
  const { zoom, device } = useStore(s => s.postView);
  const st = useStore.getState;
  const fit = () => {
    const el = scrollRef?.current;
    if (!el) return st().setZoom(1);
    const dev = DEVICES[device] || DEVICES.desktop;
    const postW = dev.width || 900;
    const avail = el.clientWidth - 48;
    st().setZoom(clampZoom(Math.min(1, avail / postW)));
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
        <button className="btn btn-xs" title="Fit the post to the window" onClick={fit}>Fit</button>
      </div>
    </div>
  );
}
