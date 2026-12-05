import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { connectionOptions, friendlyDbError, T } from "../api/_lib/db.js";
import dbHandler from "../api/db.js";

function mockRes() { const r = { statusCode: 0, headers: {}, body: "" }; r.setHeader = (k, v) => { r.headers[k] = v; }; r.end = b => { r.body = b; }; return r; }
async function call(body, method = "POST") {
  const res = mockRes();
  await dbHandler({ method, body }, res);
  return { status: res.statusCode, ...JSON.parse(res.body) };
}

describe("database connection settings", () => {
  it("keeps encryption on for sslmode=require without needing a certificate file", () => {
    const o = connectionOptions("postgresql://doadmin:p%23w@host:25060/telegram-channel-db?sslmode=require&sslrootcert=/path/to/ca.crt", "");
    expect(o.ssl).toEqual({ rejectUnauthorized: false });
    expect(o.connectionString).toBe("postgresql://doadmin:p%23w@host:25060/telegram-channel-db");
  });
  it("verifies the server when a CA certificate is given", () => {
    const o = connectionOptions("postgresql://u:p@h:25060/d?sslmode=verify-full", "-----BEGIN CERTIFICATE-----\\nabc\\n-----END CERTIFICATE-----");
    expect(o.ssl.rejectUnauthorized).toBe(true);
    expect(o.ssl.ca).toContain("\nabc\n");
  });
  it("explains a DATABASE_URL that is missing the user name or isn't a URL", () => {
    expect(() => connectionOptions("postgresql://AVNS_secret@host:25060/db?sslmode=require", "")).toThrow(/no password.*doadmin:PASSWORD/);
    expect(() => connectionOptions("host=h port=25060 user=doadmin", "")).toThrow(/must start with postgresql:\/\//);
    expect(() => connectionOptions("postgresql://doadmin:pw@ho st:25060/db", "")).toThrow(/isn't a valid address/);
    expect(connectionOptions('"postgresql://doadmin:pw@host:25060/db?sslmode=require"', "").connectionString).toBe("postgresql://doadmin:pw@host:25060/db");
  });
  it("allows plain connections only when asked (local dev)", () => {
    expect(connectionOptions("postgresql://u:p@localhost:5432/d?sslmode=disable", "").ssl).toBe(false);
  });
  it("uses the bhw schema by default and rejects unsafe schema names", () => {
    const before = process.env.DB_SCHEMA;
    delete process.env.DB_SCHEMA;
    expect(T("bhw_threads")).toBe('"bhw"."bhw_threads"');
    process.env.DB_SCHEMA = 'bhw"; drop table x; --';
    expect(() => T("bhw_threads")).toThrow(/valid schema/);
    if (before === undefined) delete process.env.DB_SCHEMA; else process.env.DB_SCHEMA = before;
  });
  it("explains common database errors", () => {
    expect(friendlyDbError({ code: "23505", message: "dup" })).toMatchObject({ status: 409, code: "duplicate" });
    expect(friendlyDbError({ code: "28P01", message: "x" })).toMatchObject({ code: "db_auth" });
    expect(friendlyDbError({ code: "ETIMEDOUT", message: "connect ETIMEDOUT" })).toMatchObject({ code: "db_unreachable", message: expect.stringMatching(/trusted sources/) });
  });
});

describe("/api/db without a database", () => {
  it("says DATABASE_URL is missing", async () => {
    const before = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    const out = await call({ action: "listThreads" });
    expect(out).toMatchObject({ status: 503, code: "no_db", error: expect.stringMatching(/DATABASE_URL/) });
    if (before !== undefined) process.env.DATABASE_URL = before;
  });
  it("refuses unknown actions and GET", async () => {
    expect(await call({ action: "dropEverything" })).toMatchObject({ status: 400, code: "bad_action" });
    expect(await call({ action: "toString" })).toMatchObject({ status: 400, code: "bad_action" });
    expect(await call(null, "GET")).toMatchObject({ status: 405 });
  });
});

// Runs only when TEST_DATABASE_URL points at a throwaway Postgres that has db/digitalocean_setup.sql applied
const TEST_DB = process.env.TEST_DATABASE_URL;
describe.skipIf(!TEST_DB)("/api/db against a real Postgres", () => {
  let saved;
  beforeAll(() => { saved = process.env.DATABASE_URL; process.env.DATABASE_URL = TEST_DB; });
  afterAll(async () => { await globalThis.__bhwPool?.end(); globalThis.__bhwPool = null; if (saved === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = saved; });

  it("saves, updates, lists and deletes a thread (blocks stay a JSON array)", async () => {
    const row = { id: "t_test1", account_slot: 2, account_name: "ZenWolf", title: "Draft", thread_title: "Reddit posts", is_template: false, status: "draft", blocks: [{ type: "heading", title: "Hi" }], bbcode: "[b]x[/b]", created_at: "2026-12-05T07:00:00.000Z", updated_at: "2026-12-05T07:00:00.000Z" };
    expect(await call({ action: "upsertThread", row })).toMatchObject({ status: 200 });
    expect(await call({ action: "upsertThread", row: { ...row, title: "Final", updated_at: "2026-12-05T08:00:00.000Z" } })).toMatchObject({ status: 200 });
    const list = (await call({ action: "listThreads" })).data;
    const t = list.find(x => x.id === "t_test1");
    expect(t).toMatchObject({ title: "Final", blocks: [{ type: "heading", title: "Hi" }], is_template: false });
    expect(new Date(t.updated_at).toISOString()).toBe("2026-12-05T08:00:00.000Z");
    await call({ action: "deleteThread", id: "t_test1" });
    expect((await call({ action: "listThreads" })).data.find(x => x.id === "t_test1")).toBeUndefined();
  });

  it("upserts account branding", async () => {
    await call({ action: "upsertAccount", slot: 9, data: { name: "Test", services: ["a"] }, updatedAt: "2026-12-05T07:00:00.000Z" });
    await call({ action: "upsertAccount", slot: 9, data: { name: "Test 2", services: [] }, updatedAt: "2026-12-05T09:00:00.000Z" });
    const acc = (await call({ action: "listAccounts" })).data.find(a => a.slot === 9);
    expect(acc.data).toEqual({ name: "Test 2", services: [] });
  });

  it("handles competitors, duplicates and counts", async () => {
    const row = { url: "https://www.blackhatworld.com/seo/x.1/", url_normalized: "bhw:1-test", site: "blackhatworld", status: "pending", title: null, error: null, raw_content: null, analysis: null };
    const c = (await call({ action: "insertCompetitor", row })).data;
    expect(c.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await call({ action: "insertCompetitor", row })).toMatchObject({ status: 409, code: "duplicate" });
    const up = (await call({ action: "updateCompetitor", id: c.id, patch: { status: "analyzed", analysis: { mainService: "SEO" }, raw_content: { text: "t", images: [] }, sneaky: "ignored" } })).data;
    expect(up).toMatchObject({ status: "analyzed", analysis: { mainService: "SEO" }, raw_content: { text: "t", images: [] } });
    expect(new Date(up.updated_at) >= new Date(c.updated_at)).toBe(true);
    expect((await call({ action: "competitorCounts" })).data).toMatchObject({ total: expect.any(Number), analyzed: expect.any(Number) });
    expect((await call({ action: "listCompetitors" })).data.some(x => x.id === c.id)).toBe(true);
    await call({ action: "deleteCompetitor", id: c.id });
    expect(await call({ action: "updateCompetitor", id: c.id, patch: { status: "x" } })).toMatchObject({ status: 404 });
  });

  it("logs generated images and filters them by account", async () => {
    const img = (await call({ action: "insertImage", row: { account_slot: 7, kind: "banner", instructions: "", spec: { kind: "banner", colors: ["#fff"] }, url: "https://x.supabase.co/storage/v1/object/public/bhw-images/a.png" } })).data;
    expect(img.spec).toEqual({ kind: "banner", colors: ["#fff"] });
    const mine = (await call({ action: "listImages", accountSlot: 7 })).data;
    expect(mine.every(i => i.account_slot === 7) && mine.length >= 1).toBe(true);
  });
});
