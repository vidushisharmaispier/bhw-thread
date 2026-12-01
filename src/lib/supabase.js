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
  if (/permission denied/i.test(msg)) msg = "Permission denied. Run the GRANT lines in supabase_setup.sql";
  throw new Error(msg);
}

const toRow = e => ({ id: e.id, account_slot: e.accountSlot, account_name: e.accountName, title: e.title, thread_title: e.threadTitle, is_template: e.isTemplate, blocks: e.blocks, bbcode: e.bbcode, created_at: e.createdAt, updated_at: e.updatedAt });
const fromRow = r => normalizeLibEntry({ id: r.id, accountSlot: r.account_slot, accountName: r.account_name, title: r.title, threadTitle: r.thread_title, isTemplate: r.is_template, blocks: r.blocks, bbcode: r.bbcode, createdAt: r.created_at, updatedAt: r.updated_at, synced: true });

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
