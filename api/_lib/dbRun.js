// One entry point for database actions: through the droplet service when DB_PROXY_URL is set
// (Vercel), otherwise straight to Postgres with DATABASE_URL (npm run dev, or the droplet itself).
import { dbConfigured } from "./db.js";
import { proxyConfigured, forwardToProxy } from "./dbProxy.js";
import { runAction } from "./dbActions.js";

export const dbAvailable = () => proxyConfigured() || dbConfigured();
export const dbMode = () => (proxyConfigured() ? "droplet" : dbConfigured() ? "direct" : "none");

export function runDb(body) {
  return proxyConfigured() ? forwardToProxy(body) : runAction(body);
}
