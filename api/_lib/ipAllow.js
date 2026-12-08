// Checks a visitor's IP address against ALLOWED_IPS (used by middleware.js).
// ALLOWED_IPS is a comma/space separated list of addresses or ranges, for example:
//   ALLOWED_IPS=203.0.113.7, 198.51.100.0/24, 2001:db8::/48
// IPv4, IPv6 and CIDR ranges are supported. "::ffff:1.2.3.4" is treated as 1.2.3.4.

function v4ToBig(s) {
  const parts = s.split(".");
  if (parts.length !== 4) return null;
  let n = 0n;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = (n << 8n) | BigInt(v);
  }
  return n;
}

function v6ToBig(s) {
  let str = s.toLowerCase();
  const zone = str.indexOf("%");
  if (zone >= 0) str = str.slice(0, zone);
  // an embedded IPv4 tail, e.g. ::ffff:1.2.3.4
  const m = str.match(/^(.*:)(\d+\.\d+\.\d+\.\d+)$/);
  if (m) {
    const v4 = v4ToBig(m[2]);
    if (v4 === null) return null;
    str = m[1] + ((v4 >> 16n) & 0xffffn).toString(16) + ":" + (v4 & 0xffffn).toString(16);
  }
  const halves = str.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  let n = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    n = (n << 16n) | BigInt(parseInt(g, 16));
  }
  return n;
}

// -> { v: 4 | 6, n: BigInt } or null. IPv4-mapped IPv6 addresses become plain IPv4.
export function parseIp(raw) {
  const s = String(raw ?? "").trim().replace(/^\[|\]$/g, "");
  if (!s) return null;
  if (s.includes(":")) {
    const n = v6ToBig(s);
    if (n === null) return null;
    if (n >> 32n === 0xffffn) return { v: 4, n: n & 0xffffffffn };
    return { v: 6, n };
  }
  const n = v4ToBig(s);
  return n === null ? null : { v: 4, n };
}

// "1.2.3.4", "1.2.3.0/24", "2001:db8::/32" -> { v, net, bits } ; invalid entries are skipped
export function parseAllowList(value) {
  const out = [];
  for (const item of String(value ?? "").split(/[\s,;]+/)) {
    if (!item) continue;
    const [addr, prefix] = item.split("/");
    const ip = parseIp(addr);
    if (!ip) continue;
    const max = ip.v === 4 ? 32 : 128;
    let bits = max;
    if (prefix !== undefined) {
      if (!/^\d{1,3}$/.test(prefix) || Number(prefix) > max) continue;
      bits = Number(prefix);
    }
    const shift = BigInt(max - bits);
    out.push({ v: ip.v, bits, net: (ip.n >> shift) << shift });
  }
  return out;
}

export function ipAllowed(raw, list) {
  const ip = parseIp(raw);
  if (!ip) return false;
  return list.some(e => {
    if (e.v !== ip.v) return false;
    const shift = BigInt((e.v === 4 ? 32 : 128) - e.bits);
    return (ip.n >> shift) << shift === e.net;
  });
}

// The address Vercel saw. Vercel sets these headers itself, so a visitor can't fake them.
export function clientIp(headers) {
  const get = k => (typeof headers?.get === "function" ? headers.get(k) : headers?.[k]) || "";
  return get("x-real-ip").trim() || get("x-forwarded-for").split(",")[0].trim();
}
