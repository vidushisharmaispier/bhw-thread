// Channel Intel dashboard → DigitalOcean (read-only).
// On Vercel the dashboard can't reach the database directly, so its server sends each SELECT here
// (with CI_QUERY_KEY over HTTPS, certificate pinned). Every query runs in a READ ONLY transaction with a
// time limit: it can read the telegram tables but can never change or delete anything.
import pg from "pg";
import { withClient } from "../api/_lib/db.js";

const MAX_ROWS = 20000;

// Same answers as Supabase gave the dashboard: numbers as numbers, dates as text, timestamps as ISO text.
export const CI_TYPES = {
  getTypeParser(oid, format) {
    if (oid === 20 || oid === 1700) return v => (v === null ? null : Number(v));        // bigint, numeric
    if (oid === 1082) return v => v;                                                     // date: keep "2026-12-05"
    const base = pg.types.getTypeParser(oid, format);
    if (oid === 1114 || oid === 1184) return v => { const d = base(v); return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : d; };
    return base;
  }
};

export function checkSql(sql) {
  const text = String(sql || "").trim().replace(/;\s*$/, "").trim();
  if (!text) throw Object.assign(new Error("Empty query"), { status: 400, app: true });
  if (text.includes(";")) throw Object.assign(new Error("Only one statement per request"), { status: 400, app: true });
  if (!/^(select|with)\b/i.test(text.replace(/^(\s|--[^\n]*\n|\/\*[\s\S]*?\*\/)+/, ""))) throw Object.assign(new Error("Only SELECT queries are allowed"), { status: 400, app: true });
  return text;
}

export async function runReadOnly(sql, params = []) {
  const text = checkSql(sql);
  if (!Array.isArray(params)) throw Object.assign(new Error("params must be a list"), { status: 400, app: true });
  return withClient(async client => {
    await client.query("begin transaction read only");
    try {
      await client.query("set local statement_timeout = '20s'");
      await client.query("select 1"); // after a statement has run, the transaction can't be switched to read-write
      const res = await client.query({ text, values: params, types: CI_TYPES });
      return { rows: res.rows.slice(0, MAX_ROWS), rowCount: res.rowCount };
    } finally {
      await client.query("rollback").catch(() => {});
    }
  });
}
