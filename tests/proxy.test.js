import { describe, it, expect, beforeAll, afterAll } from "vitest";
import https from "node:https";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createHandler } from "../server/db-server.mjs";
import dbHandler from "../api/db.js";
import healthHandler from "../api/health.js";
import { proxyRequestOptions } from "../api/_lib/dbProxy.js";

function mockRes() { const r = { statusCode: 0, headers: {}, body: "" }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.end = b => { r.body = b; }; return r; }
async function callApi(body) { const res = mockRes(); await dbHandler({ method: "POST", body }, res); return { status: res.statusCode, ...JSON.parse(res.body) }; }

const hasOpenssl = (() => { try { execFileSync("openssl", ["version"]); return true; } catch { return false; } })();
const KEY = "k".repeat(64);
const ENV = ["DB_PROXY_URL", "DB_PROXY_KEY", "DB_PROXY_CERT", "DATABASE_URL"];

describe("proxy settings", () => {
  it("needs the key and, for https, the certificate", () => {
    expect(() => proxyRequestOptions({ DB_PROXY_URL: "https://1.2.3.4:8787" })).toThrow(/DB_PROXY_KEY/);
    expect(() => proxyRequestOptions({ DB_PROXY_URL: "https://1.2.3.4:8787", DB_PROXY_KEY: KEY })).toThrow(/DB_PROXY_CERT/);
    const o = proxyRequestOptions({ DB_PROXY_URL: "https://1.2.3.4:8787/", DB_PROXY_KEY: KEY, DB_PROXY_CERT: "-----BEGIN CERTIFICATE-----\\nx\\n-----END CERTIFICATE-----" });
    expect(o.url.href).toBe("https://1.2.3.4:8787/api/db");
    expect(o.options).toMatchObject({ rejectUnauthorized: true, headers: { "X-BHW-Proxy-Key": KEY } });
    expect(o.options.ca).toContain("\nx\n");
  });
});

describe.skipIf(!hasOpenssl)("Vercel /api/db → droplet service over HTTPS", () => {
  let server, port, dir, saved = {};
  const ran = [];
  beforeAll(async () => {
    ENV.forEach(k => { saved[k] = process.env[k]; delete process.env[k]; });
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "bhwproxy-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=bhw-db", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", path.join(dir, "key.pem"), "-out", path.join(dir, "cert.pem")], { stdio: "ignore" });
    process.env.DB_PROXY_KEY = KEY;
    // fake database actions so this test doesn't need Postgres
    const run = async body => {
      ran.push(body.action);
      if (body.action === "listThreads") return [{ id: "t1", title: "Hello", blocks: [{ type: "text" }] }];
      if (body.action === "ping") return { schema: "bhw", threads: 17 };
      if (body.action === "insertCompetitor") throw Object.assign(new Error("duplicate"), { status: 409, code: "duplicate", app: true });
      return { ok: true };
    };
    server = https.createServer({ cert: fs.readFileSync(path.join(dir, "cert.pem")), key: fs.readFileSync(path.join(dir, "key.pem")) }, createHandler(run, () => KEY));
    await new Promise(r => server.listen(0, "127.0.0.1", r));
    port = server.address().port;
    process.env.DB_PROXY_URL = `https://127.0.0.1:${port}`;
    process.env.DB_PROXY_CERT = fs.readFileSync(path.join(dir, "cert.pem"), "utf8").replace(/\n/g, "\\n"); // as pasted on one line
  });
  afterAll(() => { server?.close(); ENV.forEach(k => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }); });

  it("forwards actions and returns their data", async () => {
    const out = await callApi({ action: "listThreads" });
    expect(out).toMatchObject({ status: 200, data: [{ id: "t1", title: "Hello", blocks: [{ type: "text" }] }] });
  });
  it("passes database errors (like duplicates) through unchanged", async () => {
    expect(await callApi({ action: "insertCompetitor", row: {} })).toMatchObject({ status: 409, code: "duplicate" });
  });
  it("reports the droplet connection in /api/health?probe=1", async () => {
    const res = mockRes();
    await healthHandler({ method: "GET", url: "/api/health?probe=1" }, res);
    expect(JSON.parse(res.body)).toMatchObject({ db: true, dbMode: "droplet", dbProbe: { ok: true, schema: "bhw", threads: 17 } });
  });
  it("never lets the browser run the server-only usage counter", async () => {
    const before = ran.length;
    expect(await callApi({ action: "countUsage", limit: 1 })).toMatchObject({ status: 400, code: "bad_action" });
    expect(ran.length).toBe(before);
  });
  it("refuses a wrong key", async () => {
    process.env.DB_PROXY_KEY = "x".repeat(64);
    expect(await callApi({ action: "listThreads" })).toMatchObject({ status: 503, code: "proxy_key_rejected" });
    process.env.DB_PROXY_KEY = KEY;
  });
  it("refuses a server whose certificate doesn't match (no man-in-the-middle)", async () => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), "bhwother-"));
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=other", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", path.join(other, "k.pem"), "-out", path.join(other, "c.pem")], { stdio: "ignore" });
    const good = process.env.DB_PROXY_CERT;
    process.env.DB_PROXY_CERT = fs.readFileSync(path.join(other, "c.pem"), "utf8");
    expect(await callApi({ action: "listThreads" })).toMatchObject({ status: 503, code: "proxy_cert_mismatch" });
    process.env.DB_PROXY_CERT = good;
  });
  it("accepts the certificate pasted on one line with spaces, or with Windows line endings", async () => {
    const good = process.env.DB_PROXY_CERT;
    const pem = fs.readFileSync(path.join(dir, "cert.pem"), "utf8");
    process.env.DB_PROXY_CERT = pem.trim().split("\n").join(" ");
    expect(await callApi({ action: "listThreads" })).toMatchObject({ status: 200 });
    process.env.DB_PROXY_CERT = `"${pem.replace(/\n/g, "\r\n")}"`;
    expect(await callApi({ action: "listThreads" })).toMatchObject({ status: 200 });
    process.env.DB_PROXY_CERT = good;
  });
  it("explains when the droplet service isn't reachable", async () => {
    process.env.DB_PROXY_URL = "https://127.0.0.1:1";
    expect(await callApi({ action: "listThreads" })).toMatchObject({ status: 503, code: "proxy_unreachable", error: expect.stringMatching(/systemctl status bhw-db/) });
    process.env.DB_PROXY_URL = `https://127.0.0.1:${port}`;
  });
});

describe("droplet service request checks", () => {
  const handler = createHandler(async () => ({ ok: true }), () => KEY);
  async function hit(method, url, headers = {}, body = "") {
    const { Readable } = await import("node:stream");
    const req = Readable.from(body ? [Buffer.from(body)] : []);
    Object.assign(req, { method, url, headers });
    let status = 0, out = "";
    const res = { writeHead: s => { status = s; }, end: b => { out = b; } };
    await handler(req, res);
    return { status, ...JSON.parse(out) };
  }
  it("answers /health without a key but nothing else", async () => {
    expect(await hit("GET", "/health")).toMatchObject({ status: 200, ok: true });
    expect(await hit("POST", "/api/db", {}, "{}")).toMatchObject({ status: 401 });
    expect(await hit("GET", "/api/db")).toMatchObject({ status: 405 });
    expect(await hit("GET", "/anything")).toMatchObject({ status: 404 });
  });
});
