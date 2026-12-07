import { describe, it, expect, afterAll } from "vitest";
import { checkSql, runReadOnly } from "../server/ci-query.mjs";

describe("Channel Intel relay: only single SELECTs", () => {
  it("accepts SELECT and WITH, refuses everything else", () => {
    expect(checkSql(" select 1 ; ")).toBe("select 1");
    expect(checkSql("-- note\nwith x as (select 1) select * from x")).toMatch(/^-- note/);
    expect(() => checkSql("delete from t")).toThrow(/Only SELECT/);
    expect(() => checkSql("select 1; drop table t")).toThrow(/one statement/);
    expect(() => checkSql("")).toThrow(/Empty/);
  });
});

const TEST_DB = process.env.TEST_DATABASE_URL;
describe.skipIf(!TEST_DB)("Channel Intel relay against Postgres", () => {
  const saved = process.env.DATABASE_URL;
  process.env.DATABASE_URL = TEST_DB;
  afterAll(async () => { await globalThis.__bhwPool?.end(); globalThis.__bhwPool = null; if (saved === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = saved; });

  it("returns numbers, dates and ISO timestamps like Supabase did", async () => {
    const { rows } = await runReadOnly("select 5::bigint as big, 1.5::numeric as num, date '2026-12-05' as day, timestamptz '2026-12-05 08:00:00+00' as ts, $1::text as p", ["x"]);
    expect(rows).toEqual([{ big: 5, num: 1.5, day: "2026-12-05", ts: "2026-12-05T08:00:00.000Z", p: "x" }]);
  });
  it("can never write, even through a WITH or a function", async () => {
    await expect(runReadOnly("with x as (insert into pg_temp.nothing values (1) returning 1) select * from x")).rejects.toBeTruthy();
    await expect(runReadOnly("select set_config('transaction_read_only', 'off', true)")).rejects.toBeTruthy();
  });
});
