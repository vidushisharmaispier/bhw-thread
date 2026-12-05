import { handler, httpError } from "./_lib/http.js";
import { runDb } from "./_lib/dbRun.js";

// POST /api/db { action, ...args }  (called by the browser)
// The browser can only ask for the fixed actions in api/_lib/dbActions.js; it never sends SQL.
// Runs against DATABASE_URL directly, or through the droplet database service when DB_PROXY_URL is set.
const SERVER_ONLY = new Set(["countUsage"]); // the AI usage counter is only for the server itself

export default handler(async (body, req) => {
  if (req?.method !== "POST") throw httpError(405, "Use POST", "bad_request");
  if (SERVER_ONLY.has(body?.action)) throw httpError(400, `Unknown database action "${body?.action}"`, "bad_action");
  return { data: await runDb(body) };
});
