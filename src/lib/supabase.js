// Supabase connection — configured only in the .env file, never in the interface.
//   VITE_SUPABASE_URL=https://xxxx.supabase.co
//   VITE_SUPABASE_ANON_KEY=<anon / publishable key>   (never the service_role key)
import { createClient } from "@supabase/supabase-js";
import { normalizeSupaUrl, keyProblem, normalizeLibEntry, dataUrlToBlob } from "./core.js";

const URL_ = normalizeSupaUrl(import.meta.env.VITE_SUPABASE_URL || "");
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
export const BUCKET = (import.meta.env.VITE_SUPABASE_BUCKET || "bhw-images").trim();
export const dbKeyProblem = keyProblem(KEY);
export const dbReady = !!(URL_ && KEY && !dbKeyProblem);
if (dbKeyProblem) console.error("[BHW] " + dbKeyProblem);

export const supabase = dbReady ? createClient(URL_, KEY, { auth: { persistSession: false } }) : null;

function check({ error }) {
  if (!error) return;
  let msg = error.message || String(error);
  if (/does not exist|Could not find the table/i.test(msg)) msg = "Tables not found. Run supabase_setup.sql once";
  if (/permission denied|row-level security/i.test(msg)) msg = "Permission denied. Run the Phase 1 SQL update once in Supabase";
  if (/Could not find the '.*' column|column .* does not exist/i.test(msg)) msg = "The database needs the Phase 1 update. Run supabase/migrations/002_phase1_login_services.sql once";
  throw new Error(msg);
}

const toRow = e => ({ id: e.id, account_slot: e.accountSlot, account_name: e.accountName, title: e.title, thread_title: e.threadTitle, is_template: e.isTemplate, status: e.status || "draft", blocks: e.blocks, bbcode: e.bbcode, created_at: e.createdAt, updated_at: e.updatedAt });
const fromRow = r => normalizeLibEntry({ id: r.id, accountSlot: r.account_slot, accountName: r.account_name, title: r.title, threadTitle: r.thread_title, isTemplate: r.is_template, status: r.status, blocks: r.blocks, bbcode: r.bbcode, createdAt: r.created_at, updatedAt: r.updated_at, synced: true });

export async function dbUpsertThread(entry) {
  check(await supabase.from("bhw_threads").upsert(toRow(entry), { onConflict: "id" }));
}
export async function dbDeleteThread(id) {
  check(await supabase.from("bhw_threads").delete().eq("id", id));
}
export async function dbListThreads() {
  const res = await supabase.from("bhw_threads").select("*").order("updated_at", { ascending: false }).limit(500);
  check(res);
  return (res.data || []).map(fromRow);
}
export async function dbListAccounts() {
  const res = await supabase.from("bhw_accounts").select("*");
  check(res);
  return res.data || [];
}
export async function dbUpsertAccount(slot, data, updatedAt) {
  check(await supabase.from("bhw_accounts").upsert({ slot, data, updated_at: updatedAt }, { onConflict: "slot" }));
}
// Upload a browser-only image and return its public URL (BHW can display it)
export async function dbUploadImage(dataUrl, folder) {
  const blob = dataUrlToBlob(dataUrl);
  const ext = (blob.type.split("/")[1] || "png").replace("jpeg", "jpg");
  const path = `${folder || "images"}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const res = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: true, cacheControl: "31536000" });
  if (res.error) throw new Error(res.error.message);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// ---------- dashboard counts ----------
export async function dbCompetitorCounts() {
  const total = await supabase.from("competitor_threads").select("id", { count: "exact", head: true });
  check(total);
  const done = await supabase.from("competitor_threads").select("id", { count: "exact", head: true }).eq("status", "analyzed");
  check(done);
  return { total: total.count || 0, analyzed: done.count || 0 };
}

// ---------- competitor research ----------
export async function dbListCompetitors() {
  const res = await supabase.from("competitor_threads").select("*").order("created_at", { ascending: false }).limit(500);
  check(res);
  return res.data || [];
}
export async function dbInsertCompetitor(row) {
  const res = await supabase.from("competitor_threads").insert(row).select().single();
  if (res.error && /duplicate|unique/i.test(res.error.message)) throw new Error("This thread is already in your list");
  check(res);
  return res.data;
}
export async function dbUpdateCompetitor(id, patch) {
  const res = await supabase.from("competitor_threads").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select().single();
  if (res.error && /duplicate|unique/i.test(res.error.message)) throw new Error("Another saved URL already points to this thread");
  check(res);
  return res.data;
}
export async function dbDeleteCompetitor(id) { check(await supabase.from("competitor_threads").delete().eq("id", id)); }

// ---------- generated graphics library ----------
export async function dbInsertImage(row) {
  const res = await supabase.from("bhw_images").insert(row).select().single();
  check(res);
  return res.data;
}
export async function dbListImages(accountSlot) {
  let q = supabase.from("bhw_images").select("*").order("created_at", { ascending: false }).limit(60);
  if (accountSlot) q = q.eq("account_slot", accountSlot);
  const res = await q;
  check(res);
  return res.data || [];
}
