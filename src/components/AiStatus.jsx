import { useEffect, useState } from "react";
import { useStore } from "../store.js";

// Shows (1) a setup notice when the server has no key for the selected AI provider and
// (2) a clear banner when the free quota / rate limit is hit. Never offers a paid fallback.
export default function AiStatus({ extra }) {
  const aiReady = useStore(s => s.aiReady);
  const info = useStore(s => s.aiInfo);
  const limit = useStore(s => s.aiLimit);
  const clear = useStore(s => s.clearAiLimit);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (limit?.code !== "rate_limited") return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [limit]);

  const left = limit?.code === "rate_limited" && limit.retryAfter ? Math.max(0, Math.ceil(limit.retryAfter - (now - limit.at) / 1000)) : null;
  useEffect(() => { if (left === 0) clear(); }, [left, clear]);

  return (
    <>
      {aiReady === false && (
        <div className="notice warn" style={{ marginBottom: 12 }}>
          AI isn't set up on the server yet. Add <b>{info?.keyEnv || "GEMINI_API_KEY"}</b> in Vercel → Settings → Environment Variables (type: Secret), then redeploy.
          {(!info || info.provider === "gemini") && <> Get a free key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio</a>.</>}
          {extra ? <> {extra}</> : null}
        </div>
      )}
      {limit && (
        <div className={"notice " + (limit.code === "quota_exhausted" ? "err" : "warn")} style={{ marginBottom: 12, display: "flex", gap: 10, alignItems: "flex-start" }}>
          <div style={{ flex: 1 }}>
            <b>{limit.code === "quota_exhausted" ? "Free AI quota used up" : limit.code === "app_limit" ? "App daily AI limit reached" : "AI rate limit hit"}</b>
            {" · "}{limit.message}
            {left != null && left > 0 && <> <b>({left}s)</b></>}
          </div>
          <button className="btn btn-xs" onClick={clear}>Dismiss</button>
        </div>
      )}
    </>
  );
}

// Small line under the page title: which model is in use
export function AiModelTag() {
  const info = useStore(s => s.aiInfo);
  const aiReady = useStore(s => s.aiReady);
  if (!info || !aiReady) return null;
  return <span className="hint" style={{ marginLeft: 10, fontWeight: 400 }}>AI: {info.label} · {info.model}</span>;
}
