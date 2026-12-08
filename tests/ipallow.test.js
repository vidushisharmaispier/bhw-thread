import { describe, it, expect, afterEach } from "vitest";
import { parseAllowList, ipAllowed, parseIp, clientIp } from "../api/_lib/ipAllow.js";
import middleware from "../middleware.js";

describe("ip allow list", () => {
  it("matches exact IPv4 and ranges", () => {
    const list = parseAllowList("203.0.113.7, 198.51.100.0/24");
    expect(ipAllowed("203.0.113.7", list)).toBe(true);
    expect(ipAllowed("203.0.113.8", list)).toBe(false);
    expect(ipAllowed("198.51.100.200", list)).toBe(true);
    expect(ipAllowed("198.51.101.1", list)).toBe(false);
  });

  it("handles IPv6, ranges and IPv4-mapped addresses", () => {
    const list = parseAllowList("2001:db8::/48 203.0.113.7");
    expect(ipAllowed("2001:db8:0:1::5", list)).toBe(true);
    expect(ipAllowed("2001:db9::1", list)).toBe(false);
    expect(ipAllowed("::ffff:203.0.113.7", list)).toBe(true);
    expect(parseIp("::1")).toEqual({ v: 6, n: 1n });
  });

  it("ignores junk entries and junk addresses", () => {
    const list = parseAllowList("your_droplet_ip, 1.2.3.4/40, 999.1.1.1, 10.0.0.1");
    expect(list).toHaveLength(1);
    expect(ipAllowed("", list)).toBe(false);
    expect(ipAllowed("not-an-ip", list)).toBe(false);
  });

  it("reads the address Vercel saw", () => {
    expect(clientIp(new Headers({ "x-real-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }))).toBe("1.1.1.1");
    expect(clientIp(new Headers({ "x-forwarded-for": "2.2.2.2, 3.3.3.3" }))).toBe("2.2.2.2");
  });
});

describe("middleware", () => {
  const old = process.env.ALLOWED_IPS;
  afterEach(() => { if (old === undefined) delete process.env.ALLOWED_IPS; else process.env.ALLOWED_IPS = old; });
  const req = (path, ip) => new Request(`https://x.vercel.app${path}`, { headers: { "x-real-ip": ip } });

  it("is off when ALLOWED_IPS is empty", async () => {
    delete process.env.ALLOWED_IPS;
    expect(await middleware(req("/", "9.9.9.9"))).toBeUndefined();
  });

  it("lets the proxy through and blocks everyone else", async () => {
    process.env.ALLOWED_IPS = "203.0.113.7";
    expect(await middleware(req("/", "203.0.113.7"))).toBeUndefined();
    expect(await middleware(req("/api/db", "203.0.113.7"))).toBeUndefined();

    const page = await middleware(req("/", "9.9.9.9"));
    expect(page.status).toBe(403);
    expect(await page.text()).toContain("Proxy didn't match");
    expect(page.headers.get("cache-control")).toBe("no-store");

    const api = await middleware(req("/api/generate", "9.9.9.9"));
    expect(api.status).toBe(403);
    expect((await api.json()).code).toBe("proxy_mismatch");

    const asset = await middleware(req("/assets/index.js", "9.9.9.9"));
    expect(asset.status).toBe(403);
  });
});
