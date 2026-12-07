import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Logo } from "./controls.jsx";

const BASE = ["Writing the thread", "Designing graphics", "Originality check"];
const stageOf = step => /^Reading/i.test(step) ? -1 : /^Checking/i.test(step) ? 2 : /graphic/i.test(step) ? 1 : 0;

// Full-screen loader with a blurred background, shown while a thread is being generated.
export default function GenOverlay({ acc, step, reading = false }) {
  const STAGES = reading ? ["Reading the competitor thread", ...BASE] : BASE;
  const [secs, setSecs] = useState(0);
  useEffect(() => { const t0 = Date.now(); const t = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);
  const stage = stageOf(step || "") + (reading ? 1 : 0);
  const color = acc?.theme?.primary || "var(--ui-accent)";

  return createPortal(
    <div className="gen-overlay" role="alertdialog" aria-modal="true" aria-busy="true" aria-label="Generating thread">
      <div className="gen-overlay-card">
        <div className="gen-ring" style={{ "--ring": color }}>
          {acc && <Logo acc={acc} className="gen-ring-logo" />}
        </div>
        <div className="gen-overlay-title">Creating {acc ? `${acc.name}'s` : "your"} thread</div>
        <div className="gen-overlay-step">{step || "Starting…"}</div>
        <div className="gen-stages">
          {STAGES.map((s, i) => (
            <div key={s} className={"gen-stage" + (i < stage ? " done" : i === stage ? " active" : "")} style={{ "--ring": color }}>
              <span className="dot">{i < stage ? "✓" : i + 1}</span>{s}
            </div>
          ))}
        </div>
        <div className="gen-overlay-time">{Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")} · {secs < 75 ? "usually about a minute" : "Gemini is slow right now, still working (up to 5 min)"}. Please keep this tab open.</div>
      </div>
    </div>,
    document.body
  );
}
