// Forwards database actions to the droplet database service (server/db-server.mjs) over HTTPS.
// Used when the database only accepts connections from your droplet (DigitalOcean trusted sources),
// e.g. on Vercel, whose outgoing addresses change all the time.
//   DB_PROXY_URL=https://DROPLET_IP:8787       the droplet service
//   DB_PROXY_KEY=<long random key>             shared secret (the setup script prints it)
//   DB_PROXY_CERT=-----BEGIN CERTIFICATE-----  the droplet's own certificate (printed by the setup script);
//                                              only a server holding the matching private key is accepted
import https from "node:https";
import http from "node:http";
import { httpError } from "./http.js";

const clean = v => String(v ?? "").trim();

export function proxyConfigured() {
  return !!clean(process.env.DB_PROXY_URL);
}

// Rebuild the certificate from whatever got pasted: real line breaks, "\n" text, spaces instead of
// line breaks (some settings boxes squash it onto one line), Windows line endings or surrounding quotes.
export function normalizePem(value) {
  const v = clean(value).replace(/^["']|["']$/g, "").replace(/\\n/g, "\n");
  const m = v.match(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/);
  if (!m) return v;
  const b64 = m[1].replace(/[^A-Za-z0-9+/=]/g, "");
  return `-----BEGIN CERTIFICATE-----\n${b64.match(/.{1,64}/g).join("\n")}\n-----END CERTIFICATE-----\n`;
}

export function proxyRequestOptions(env = process.env) {
  const url = new URL(clean(env.DB_PROXY_URL).replace(/\/+$/, "") + "/api/db");
  const key = clean(env.DB_PROXY_KEY);
  if (!key) throw httpError(503, "DB_PROXY_KEY is not set. Add the key printed by the droplet setup script in Vercel → Settings → Environment Variables, then redeploy", "no_proxy_key");
  const ca = normalizePem(env.DB_PROXY_CERT);
  if (url.protocol === "https:" && !ca) throw httpError(503, "DB_PROXY_CERT is not set. Add the certificate printed by the droplet setup script in Vercel, then redeploy", "no_proxy_cert");
  return {
    url,
    options: {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-BHW-Proxy-Key": key },
      ...(url.protocol === "https:" ? { ca, rejectUnauthorized: true } : {}),
      timeout: Number(env.DB_PROXY_TIMEOUT_MS) || 25000
    }
  };
}

export function forwardToProxy(body) {
  const { url, options } = proxyRequestOptions();
  const lib = url.protocol === "https:" ? https : http;
  const payload = JSON.stringify(body ?? {});
  return new Promise((resolve, reject) => {
    const req = lib.request(url, { ...options, headers: { ...options.headers, "Content-Length": Buffer.byteLength(payload) } }, res => {
      const chunks = [];
      res.on("data", c => chunks.push(c));
      res.on("end", () => {
        let out;
        try { out = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
        catch { return reject(httpError(502, `The droplet database service sent an unreadable answer (${res.statusCode})`, "proxy_bad_answer")); }
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(out.data);
        reject(httpError(res.statusCode === 401 ? 503 : res.statusCode, res.statusCode === 401 ? "The droplet database service rejected DB_PROXY_KEY. Copy the key from the droplet again" : out.error || `Droplet database service error (${res.statusCode})`, res.statusCode === 401 ? "proxy_key_rejected" : out.code || "proxy_error"));
      });
    });
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { code: "ETIMEDOUT" })));
    req.on("error", e => {
      if (/certificate|self.signed|altname|CERT_|UNABLE_TO_VERIFY/i.test(`${e.code} ${e.message}`)) return reject(httpError(503, `The droplet's certificate doesn't match DB_PROXY_CERT (${e.code || e.message}). Copy the certificate from the droplet again`, "proxy_cert_mismatch"));
      reject(httpError(503, `Can't reach the droplet database service at ${url.host} (${e.code || e.message}). Check that it's running (systemctl status bhw-db) and that port ${url.port || 443} is open`, "proxy_unreachable"));
    });
    req.end(payload);
  });
}
