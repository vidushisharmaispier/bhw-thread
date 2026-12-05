// Small helpers shared by the /api functions (Vercel-style handlers) and the droplet database service.
export function httpError(status, message, code, retryAfter) { const e = new Error(message); e.status = status; e.app = true; if (code) e.code = code; if (retryAfter) e.retryAfter = retryAfter; return e; }

export async function readBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}
export function send(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(obj));
}
export function handler(fn) {
  return async (req, res) => {
    if (req.method !== "POST" && req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
    try { send(res, 200, await fn(req.method === "POST" ? await readBody(req) : {}, req)); }
    catch (e) { console.error(e); send(res, e.status || 500, { error: e.message || "Server error", code: e.code || null, retryAfter: e.retryAfter || null }); }
  };
}
