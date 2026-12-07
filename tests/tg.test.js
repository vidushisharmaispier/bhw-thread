import { describe, it, expect, beforeAll, afterAll } from "vitest";
import fs from "node:fs";
import { handleTg } from "../server/tg-ext.mjs";
import { query } from "../api/_lib/db.js";

// Runs only against a throwaway Postgres (TEST_DATABASE_URL). Builds a telegram schema like the live one.
const TEST_DB = process.env.TEST_DATABASE_URL;
const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const call = (userId, method, path, extra = {}) => handleTg({ userId, method, path, ...extra });

describe("TG extension requests: checks without a database", () => {
  it("needs a valid user id", async () => {
    expect(await call("nope", "GET", "/rest/v1/telegram_channels")).toMatchObject({ status: 401 });
  });
  it("refuses anything the extension doesn't use", async () => {
    expect(await call(U1, "DELETE", "/rest/v1/telegram_channels")).toMatchObject({ status: 404 });
    expect(await call(U1, "GET", "/rest/v1/similar_links")).toMatchObject({ status: 404 });
    expect(await call(U1, "POST", "/rest/v1/rpc/drop_everything", { body: {} })).toMatchObject({ status: 404, data: { code: "PGRST202" } });
    expect(await call(U1, "GET", `/rest/v1/telegram_channels?user_id=eq.${U2}`)).toMatchObject({ status: 403 });
  });
});

describe.skipIf(!TEST_DB)("TG extension requests against Postgres (schema telegram)", () => {
  let saved;
  beforeAll(async () => {
    saved = process.env.DATABASE_URL; process.env.DATABASE_URL = TEST_DB;
    await query(`drop schema if exists telegram cascade; create schema telegram;
      create table telegram.telegram_channels (
        id bigint generated always as identity primary key, user_id uuid, account text, ad_title text, channel_name text,
        telegram_url text, username text not null, subscribers integer, similar_checked_at timestamptz, searched_at timestamptz,
        fetched_at timestamptz not null default now());
      create unique index telegram_channels_username_unique on telegram.telegram_channels (lower(username));
      create table telegram.similar_links (
        channel_id bigint not null references telegram.telegram_channels(id) on delete cascade,
        similar_id bigint not null references telegram.telegram_channels(id) on delete cascade,
        position smallint, seen_count integer not null default 1, first_seen_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now(), primary key (channel_id, similar_id));`);
    await query(fs.readFileSync("server/tg_functions.sql", "utf8"));
    await query(fs.readFileSync("server/tg_functions.sql", "utf8")); // safe to run twice
  });
  afterAll(async () => { await globalThis.__bhwPool?.end(); globalThis.__bhwPool = null; if (saved === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = saved; });

  it("save_channels_if_new saves new channels once, across all users", async () => {
    const body = { p_account: "Acc A", p_ad_title: "Ad 1", p_channels: [{ username: "@alpha_chan", channel_name: "Alpha" }, { username: "beta_chan", channel_name: "" }, { username: "bad!", channel_name: "x" }, { username: "ALPHA_CHAN" }] };
    expect(await call(U1, "POST", "/rest/v1/rpc/save_channels_if_new", { body })).toEqual({ status: 200, data: { saved: 2, duplicates: 0 } });
    const again = { p_account: "Acc B", p_ad_title: "Ad 2", p_channels: [{ username: "alpha_chan" }, { username: "gamma_chan", channel_name: "Gamma" }] };
    expect(await call(U2, "POST", "/rest/v1/rpc/save_channels_if_new", { body: again })).toEqual({ status: 200, data: { saved: 1, duplicates: 1 } });
    const rows = (await query("select username, user_id, account, channel_name from telegram.telegram_channels order by id")).rows;
    expect(rows).toEqual([
      { username: "alpha_chan", user_id: U1, account: "Acc A", channel_name: "Alpha" },
      { username: "beta_chan", user_id: U1, account: "Acc A", channel_name: "beta_chan" },
      { username: "gamma_chan", user_id: U2, account: "Acc B", channel_name: "Gamma" }
    ]);
  });

  it("lists only this browser's rows, with Supabase-style paging and ordering", async () => {
    const r = await call(U1, "GET", `/rest/v1/telegram_channels?select=account%2Cad_title%2Cusername&user_id=eq.${U1}&order=id.asc`, { range: "0-999" });
    expect(r).toEqual({ status: 200, data: [{ account: "Acc A", ad_title: "Ad 1", username: "alpha_chan" }, { account: "Acc A", ad_title: "Ad 1", username: "beta_chan" }] });
    const page2 = await call(U1, "GET", `/rest/v1/telegram_channels?select=username&user_id=eq.${U1}&order=id.asc`, { range: "1-1" });
    expect(page2.data).toEqual([{ username: "beta_chan" }]);
    const popup = await call(U1, "GET", `/rest/v1/telegram_channels?select=id,account,ad_title,channel_name,username,telegram_url,fetched_at&user_id=eq.${U1}&order=fetched_at.desc`);
    expect(popup.data).toHaveLength(2);
    expect(typeof popup.data[0].id).toBe("number");
    expect(popup.data[0].telegram_url).toMatch(/^https:\/\/t\.me\//);
    expect(await call(U1, "GET", "/rest/v1/telegram_channels?select=password")).toMatchObject({ status: 400 });
  });

  it("suggests channels saved in the same ads (score comes back as a number)", async () => {
    const r = await call(U1, "POST", "/rest/v1/rpc/suggest_similar_channels", { body: { seeds: ["alpha_chan"], topic_words: [], excluded: [], max_results: 10 } });
    expect(r.status).toBe(200);
    expect(r.data).toEqual([{ username: "beta_chan", channel_name: "beta_chan", reason: "together", score: 1, shared_ads: 1 }]);
  });

  it("similar lists: save_similar + get_similar", async () => {
    const s = await call(U1, "POST", "/rest/v1/rpc/save_similar", { body: { p_username: "alpha_chan", p_similar: [{ username: "delta_chan", title: "Delta", subscribers: 1200 }, { username: "beta_chan" }], p_level: 1 } });
    expect(s).toEqual({ status: 200, data: { new_links: 2, seen_again: 0 } });
    const g = await call(U1, "POST", "/rest/v1/rpc/get_similar", { body: { p_username: "@alpha_chan", p_max_age_days: 30 } });
    expect(g.data).toMatchObject({ fresh: true, channels: [{ username: "delta_chan", title: "Delta", subscribers: 1200, position: 1 }, { username: "beta_chan", position: 2 }] });
    expect((await call(U1, "POST", "/rest/v1/rpc/get_similar", { body: { p_username: "unknown_chan" } })).data).toMatchObject({ fresh: false, channels: [] });
  });

  it("plain insert fallback skips usernames that already exist", async () => {
    const r = await call(U2, "POST", "/rest/v1/telegram_channels", { body: [{ account: "X", ad_title: "Y", channel_name: "Beta again", username: "beta_chan" }, { account: "X", ad_title: "Y", channel_name: "Eps", username: "epsilon_ch" }] });
    expect(r).toEqual({ status: 201, data: null });
    const names = (await query("select username from telegram.telegram_channels where user_id = $1 order by id", [U2])).rows.map(x => x.username);
    expect(names).toEqual(["gamma_chan", "epsilon_ch"]);
  });
});
