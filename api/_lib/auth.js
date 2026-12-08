// Static username + password sign-in for the Vercel site (used by middleware.js).
// Vercel → Settings → Environment Variables:
//   AUTH_USERNAME=...           AUTH_PASSWORD=...
//   AUTH_SECRET=<long random>   optional but recommended: signs the sign-in cookie
// Signing in sets an HttpOnly cookie that lasts AUTH_DAYS days (default 30).
// Changing the password (or AUTH_SECRET) signs everybody out.

export const COOKIE = "bhw_session";
const enc = new TextEncoder();
const clean = v => String(v ?? "").trim();

export function authConfigured(env = process.env) {
  return !!(clean(env.AUTH_USERNAME) && String(env.AUTH_PASSWORD ?? ""));
}

export function sessionDays(env = process.env) {
  const d = Number(env.AUTH_DAYS);
  return d > 0 && d <= 365 ? d : 30;
}

const b64url = bytes => Buffer.from(bytes).toString("base64url");

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text)));
}

// The signing key also covers the username and password, so changing either one ends old sessions.
function signingKey(env) {
  return `${clean(env.AUTH_SECRET)}\u0000${clean(env.AUTH_USERNAME)}\u0000${String(env.AUTH_PASSWORD ?? "")}`;
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Compares in constant time (both sides are hashed first, so lengths don't leak either).
export async function checkCredentials(username, password, env = process.env) {
  if (!authConfigured(env)) return false;
  const k = "bhw-login-compare";
  const [u1, u2, p1, p2] = await Promise.all([
    hmac(k, clean(username)), hmac(k, clean(env.AUTH_USERNAME)),
    hmac(k, String(password ?? "")), hmac(k, String(env.AUTH_PASSWORD ?? ""))
  ]);
  const okUser = sameBytes(u1, u2);
  const okPass = sameBytes(p1, p2);
  return okUser && okPass;
}

export async function makeToken(env = process.env, now = Date.now()) {
  const exp = now + sessionDays(env) * 86400000;
  return `${exp}.${b64url(await hmac(signingKey(env), `bhw:${exp}`))}`;
}

export async function verifyToken(token, env = process.env, now = Date.now()) {
  const m = /^(\d{10,16})\.([A-Za-z0-9_-]{43})$/.exec(String(token ?? ""));
  if (!m || Number(m[1]) < now) return false;
  const expected = b64url(await hmac(signingKey(env), `bhw:${m[1]}`));
  return sameBytes(enc.encode(expected), enc.encode(m[2]));
}

export function readCookie(header, name = COOKIE) {
  for (const part of String(header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}

// Only same-site paths after signing in (never "//evil.com" or "https://...").
export function safeNext(value) {
  const v = String(value ?? "");
  return /^\/(?![\/\\])[^\s]*$/.test(v) && !v.startsWith("/__auth/") ? v : "/";
}

// secure=false only for http://localhost during npm run dev
export function sessionCookie(token, env = process.env, secure = true) {
  return `${COOKIE}=${token}; Path=/; HttpOnly;${secure ? " Secure;" : ""} SameSite=Lax; Max-Age=${sessionDays(env) * 86400}`;
}

export const clearCookie = (secure = true) => `${COOKIE}=; Path=/; HttpOnly;${secure ? " Secure;" : ""} SameSite=Lax; Max-Age=0`;
