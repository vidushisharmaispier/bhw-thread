// Browser -> our own /api functions (the AI key stays on the server)
// Hard time limits so a loader can never spin forever (the server stops Gemini a little earlier).
const LIMITS = { generate: 295000, analyze: 200000, quick: 200000, regenerate: 120000, "fetch-thread": 45000, health: 30000 };
async function post(path, body, { retries = 1 } = {}) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      let res;
      try {
        res = await fetch(`/api/${path}`, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(LIMITS[path] || 120000) });
      } catch (fe) {
        if (fe?.name === "TimeoutError" || fe?.name === "AbortError") {
          const e = new Error(`The server didn't answer within ${Math.round((LIMITS[path] || 120000) / 1000)} seconds. Please try again (if you're on npm run dev, check its terminal for [ai] lines).`);
          e.status = 504; e.code = "timeout"; throw e;
        }
        throw fe;
      }
      const data = await res.json().catch(() => ({ error: `Server error (${res.status})` }));
      if (!res.ok) {
        const e = new Error(data.error || `Server error (${res.status})`);
        e.status = res.status; e.code = data.code || null; e.retryAfter = data.retryAfter || null;
        if (["quota_exhausted", "rate_limited", "app_limit"].includes(e.code)) {
          try { window.dispatchEvent(new CustomEvent("ai-limit", { detail: { code: e.code, message: e.message, retryAfter: e.retryAfter } })); } catch {}
        }
        throw e;
      }
      return data;
    } catch (e) {
      lastErr = e;
      if (e.status) break; // the server already retried temporary AI errors; re-sending a long generation only doubles the wait
      if (i < retries) await new Promise(r => setTimeout(r, 1200));
    }
  }
  if (lastErr && !lastErr.status && /Failed to fetch|NetworkError/i.test(lastErr.message)) lastErr.message = "Can't reach the app's server. AI features need the Vercel version (or npm run dev)";
  throw lastErr;
}
export const apiHealth = () => post("health", null, { retries: 0 });
export const apiFetchThread = url => post("fetch-thread", { url }, { retries: 0 });
export const apiAnalyze = payload => post("analyze", payload);
export const apiGenerate = payload => post("generate", payload);
export const apiRegenerate = payload => post("regenerate", payload);
export const apiQuick = payload => post("quick", payload);
