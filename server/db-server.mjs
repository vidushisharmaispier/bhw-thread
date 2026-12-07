// BHW database service for the droplet (telegram-channel-db).
// Vercel's /api/db forwards database actions here over HTTPS; this service runs them against Postgres.
// It runs the same fixed action list as /api/db (api/_lib/dbActions.js): no SQL is ever accepted from callers.
//
// Settings (environment, set by setup-droplet.sh in /opt/bhw-db/.env):
//   DATABASE_URL    postgresql://doadmin:...@HOST:25060/telegram-channel-db?sslmode=require
//   DB_SCHEMA       bhw
//   DB_PROXY_KEY    shared secret; requests without it are refused
//   TLS_CERT_FILE   /opt/bhw-db/cert.pem   (self-signed; Vercel pins it with DB_PROXY_CERT)
//   TLS_KEY_FILE    /opt/bhw-db/key.pem
//   PORT            8787
import https from "node:https";
import http from "node:http";
import fs from "node:fs";
import crypto from "node:crypto";
import { runAction } from "../api/_lib/dbActions.js";
import { handleTg } from "./tg-ext.mjs";
import { runReadOnly } from "./ci-query.mjs";

const MAX_BODY = 6 * 1024 * 1024; // Vercel can't send more than ~4.5 MB anyway
const PORT = Number(process.env.PORT) || 8787;
const currentKey = () => String(process.env.DB_PROXY_KEY || "").trim();
const currentTgKey = () => String(process.env.TG_EXT_KEY || "").trim();
const currentCiKey = () => String(process.env.CI_QUERY_KEY || "").trim();

function json(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

function keyOk(given, key) {
  const a = Buffer.from(String(given || ""));
  const b = Buffer.from(key);
  return key.length >= 32 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function createHandler(run = runAction, getKey = currentKey, getTgKey = currentTgKey, tg = handleTg, getCiKey = currentCiKey, ci = runReadOnly) {
  return async (req, res) => {
    const path = (req.url || "").split("?")[0];
    if (req.method === "GET" && path === "/health") return json(res, 200, { ok: true });
    const isTg = path === "/tg/sb";
    const isCi = path === "/ci/query";
    if (path !== "/api/db" && !isTg && !isCi) return json(res, 404, { error: "Not found" });
    if (req.method !== "POST") return json(res, 405, { error: "Use POST" });
    const keyGood = isTg ? keyOk(req.headers["x-tg-key"], getTgKey())
      : isCi ? keyOk(req.headers["x-ci-key"], getCiKey())
      : keyOk(req.headers["x-bhw-proxy-key"], getKey());
    if (!keyGood) return json(res, 401, { error: "Wrong key", message: "Wrong key", code: "bad_key" });

    const chunks = [];
    let size = 0;
    try {
      for await (const c of req) {
        size += c.length;
        if (size > MAX_BODY) return json(res, 413, { error: "Too large", code: "too_large" });
        chunks.push(c);
      }
    } catch { return json(res, 400, { error: "Bad request" }); }

    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
    catch { return json(res, 400, { error: "Invalid JSON", code: "bad_request" }); }

    if (isTg) { const out = await tg(body); return json(res, out.status, out.data); }
    if (isCi) {
      try { return json(res, 200, await ci(body.sql, body.params || [])); }
      catch (e) {
        if (!e.app) console.error(e);
        const raw = e.pgCode && !/^(ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH)$/.test(e.pgCode) && e.code !== "no_db" && e.code !== "bad_db_url";
        return json(res, e.status && e.status < 500 ? e.status : raw ? 400 : e.status || 500, { error: raw ? e.original || e.message : e.message || "Query failed", code: raw ? e.pgCode : e.code || null });
      }
    }
    try { json(res, 200, { data: await run(body) }); }
    catch (e) {
      if (!e.app) console.error(e);
      json(res, e.status || 500, { error: e.message || "Server error", code: e.code || null });
    }
  };
}

// start only when run directly (node server/db-server.mjs), not when imported by tests
if (import.meta.url === `file://${process.argv[1]}`) {
  if (currentKey().length < 32) { console.error("DB_PROXY_KEY must be set (at least 32 characters)"); process.exit(1); }
  if (!process.env.DATABASE_URL) { console.error("DATABASE_URL must be set"); process.exit(1); }
  const handler = createHandler();
  const certFile = process.env.TLS_CERT_FILE, keyFile = process.env.TLS_KEY_FILE;
  const server = certFile && keyFile
    ? https.createServer({ cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }, handler)
    : http.createServer(handler);
  server.requestTimeout = 30000;
  server.listen(PORT, "0.0.0.0", () => console.log(`[bhw-db] listening on ${certFile ? "https" : "http"}://0.0.0.0:${PORT} (schema ${process.env.DB_SCHEMA || "bhw"})`));
}
