import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { checkCredentials, makeToken, verifyToken, readCookie, safeNext, COOKIE } from "../api/_lib/auth.js";
import middleware from "../middleware.js";

const KEYS = ["AUTH_USERNAME", "AUTH_PASSWORD", "AUTH_SECRET", "AUTH_DAYS", "ALLOWED_IPS"];
let saved;
beforeEach(() => { saved = Object.fromEntries(KEYS.map(k => [k, process.env[k]])); KEYS.forEach(k => delete process.env[k]); });
afterEach(() => KEYS.forEach(k => (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k]))));

const env = { AUTH_USERNAME: "ankit", AUTH_PASSWORD: "s3cret pass", AUTH_SECRET: "x".repeat(40) };

describe("auth helpers", () => {
  it("checks the static username and password", async () => {
    expect(await checkCredentials("ankit", "s3cret pass", env)).toBe(true);
    expect(await checkCredentials(" ankit ", "s3cret pass", env)).toBe(true);
    expect(await checkCredentials("ankit", "wrong", env)).toBe(false);
    expect(await checkCredentials("other", "s3cret pass", env)).toBe(false);
    expect(await checkCredentials("ankit", "s3cret pass", {})).toBe(false);
  });

  it("signs and verifies session tokens", async () => {
    const now = Date.now();
    const t = await makeToken(env, now);
    expect(await verifyToken(t, env, now)).toBe(true);
    expect(await verifyToken(t, env, now + 31 * 86400000)).toBe(false); // expired
    expect(await verifyToken(t, { ...env, AUTH_PASSWORD: "new" }, now)).toBe(false); // password changed
    expect(await verifyToken(t.replace(/^\d/, "9"), env, now)).toBe(false); // tampered expiry
    expect(await verifyToken("junk", env, now)).toBe(false);
  });

  it("reads cookies and keeps redirects on this site", () => {
    expect(readCookie(`a=1; ${COOKIE}=abc.def; b=2`)).toBe("abc.def");
    expect(safeNext("/?capture=1")).toBe("/?capture=1");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
    expect(safeNext("/__auth/logout")).toBe("/");
  });
});

describe("sign-in middleware", () => {
  const get = (path, cookie, ip = "203.0.113.7") =>
    new Request(`https://x.vercel.app${path}`, { headers: { "x-real-ip": ip, ...(cookie ? { cookie } : {}) } });
  const login = (u, p, next = "/") =>
    new Request("https://x.vercel.app/__auth/login", {
      method: "POST", headers: { "x-real-ip": "203.0.113.7", "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username: u, password: p, next })
    });

  it("is off when no username/password is set", async () => {
    expect(await middleware(get("/"))).toBeUndefined();
  });

  it("shows the sign-in page, signs in, and lets the app through", async () => {
    Object.assign(process.env, env);
    const first = await middleware(get("/?capture=1"));
    expect(first.status).toBe(401);
    const body = await first.text();
    expect(body).toContain("Sign in");
    expect(body).toContain('value="/?capture=1"');

    const api = await middleware(get("/api/db"));
    expect(api.status).toBe(401);
    expect((await api.json()).code).toBe("signed_out");

    const bad = await middleware(login("ankit", "nope"));
    expect(bad.status).toBe(401);
    expect(await bad.text()).toContain("Wrong username or password");

    const ok = await middleware(login("ankit", "s3cret pass", "/?capture=1"));
    expect(ok.status).toBe(303);
    expect(ok.headers.get("location")).toBe("/?capture=1");
    const setCookie = ok.headers.get("set-cookie");
    expect(setCookie).toMatch(/HttpOnly; Secure; SameSite=Lax/);
    const cookie = setCookie.split(";")[0];

    expect(await middleware(get("/", cookie))).toBeUndefined();
    expect(await middleware(get("/api/generate", cookie))).toBeUndefined();

    const out = await middleware(get("/__auth/logout", cookie));
    expect(out.headers.get("set-cookie")).toMatch(/Max-Age=0/);
  });

  it("checks the proxy before the password", async () => {
    Object.assign(process.env, env, { ALLOWED_IPS: "203.0.113.7" });
    const blocked = await middleware(get("/", "", "9.9.9.9"));
    expect(blocked.status).toBe(403);
    expect(await blocked.text()).toContain("Proxy didn't match");
    expect((await middleware(get("/"))).status).toBe(401); // right proxy, not signed in yet
  });
});

describe("sign-in status for the app", () => {
  const get = (path, cookie) => new Request(`https://x.vercel.app${path}`, { headers: cookie ? { cookie } : {} });
  it("reports off, signed out and signed in", async () => {
    let r = await middleware(get("/__auth/status"));
    expect(await r.json()).toEqual({ enabled: false, signedIn: false, user: "" });
    Object.assign(process.env, env);
    r = await middleware(get("/__auth/status"));
    expect(await r.json()).toEqual({ enabled: true, signedIn: false, user: "" });
    const cookie = `${COOKIE}=${await makeToken()}`;
    r = await middleware(get("/__auth/status", cookie));
    expect(await r.json()).toEqual({ enabled: true, signedIn: true, user: "ankit" });
  });
});
