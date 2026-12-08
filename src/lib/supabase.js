// Data access for the browser.
//  • Database (threads, accounts, competitors, image library): our own /api/db function, which talks to
//    DigitalOcean Postgres on the server. The database password never reaches the browser.
//  • Image files: still uploaded to Supabase Storage (public links that BHW can display), configured in .env:
//      VITE_SUPABASE_URL=https://xxxx.supabase.co
//      VITE_SUPABASE_ANON_KEY=<anon / publishable key>   (never the service_role key)
import { createClient } from "@supabase/supabase-js";
import { normalizeSupaUrl, keyProblem, normalizeLibEntry, dataUrlToBlob } from "./core.js";

// ---------- database (via /api/db) ----------
// The single-file build has no server, so it keeps everything in the browser.
export const dbReady = import.meta.env.MODE !== "single";

async function call(action, args = {}) {
  let res;
  try {
    res = await fetch("/api/db", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...args }), signal: AbortSignal.timeout(30000) });
  } catch (e) {
    if (e?.name === "TimeoutError" || e?.name === "AbortError") throw new Error("The database didn't answer within 30 seconds. Try again");
    throw new Error("Can't reach the app's server (database features need the Vercel version or npm run dev)");
  }
  const out = await res.json().catch(() => ({ error: `Server error (${res.status})` }));
  if (!res.ok) {
    const e = new Error(out.error || `Server error (${res.status})`);
    e.status = res.status; e.code = out.code || null;
    throw e;
  }
  return out.data;
}

const toRow = e => ({ id: e.id, account_slot: e.accountSlot, account_name: e.accountName, title: e.title, thread_title: e.threadTitle, is_template: e.isTemplate, status: e.status || "draft", blocks: e.blocks, bbcode: e.bbcode, created_at: e.createdAt, updated_at: e.updatedAt });
const fromRow = r => normalizeLibEntry({ id: r.id, accountSlot: r.account_slot, accountName: r.account_name, title: r.title, threadTitle: r.thread_title, isTemplate: r.is_template, status: r.status, blocks: r.blocks, bbcode: r.bbcode, createdAt: r.created_at, updatedAt: r.updated_at, synced: true });

export async function dbUpsertThread(entry) { await call("upsertThread", { row: toRow(entry) }); }
export async function dbDeleteThread(id) { await call("deleteThread", { id }); }
// Remove an image from the library (the file stays online). Older droplet services don't know
// "hideImage" yet; for those a 'hidden' marker row is added with insertImage instead.
export async function dbHideImage(url) {
  try { return await call("hideImage", { url }); }
  catch (e) {
    if (e.code !== "bad_action" && !/Unknown database action/i.test(e.message)) throw e;
    return call("insertImage", { row: { kind: "hidden", url } });
  }
}
export async function dbListThreads() { return ((await call("listThreads")) || []).map(fromRow); }
export async function dbListAccounts() { return (await call("listAccounts")) || []; }
export async function dbUpsertAccount(slot, data, updatedAt) { await call("upsertAccount", { slot, data, updatedAt }); }

// ---------- dashboard counts ----------
export async function dbCompetitorCounts() { return call("competitorCounts"); }

// ---------- competitor research ----------
export async function dbListCompetitors() { return (await call("listCompetitors")) || []; }
export async function dbInsertCompetitor(row) {
  try { return await call("insertCompetitor", { row }); }
  catch (e) { if (e.code === "duplicate") throw new Error("This thread is already in your list"); throw e; }
}
export async function dbUpdateCompetitor(id, patch) {
  try { return await call("updateCompetitor", { id, patch }); }
  catch (e) { if (e.code === "duplicate") throw new Error("Another saved URL already points to this thread"); throw e; }
}
export async function dbDeleteCompetitor(id) { await call("deleteCompetitor", { id }); }

// ---------- generated graphics library ----------
export async function dbInsertImage(row) { return call("insertImage", { row }); }
export async function dbListImages(accountSlot, limit) { return (await call("listImages", { accountSlot, limit })) || []; }

// ---------- image files (Supabase Storage) ----------
const URL_ = normalizeSupaUrl(import.meta.env.VITE_SUPABASE_URL || "");
const KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || "").trim();
export const BUCKET = (import.meta.env.VITE_SUPABASE_BUCKET || "bhw-images").trim();
export const storageKeyProblem = keyProblem(KEY);
export const storageReady = !!(URL_ && KEY && !storageKeyProblem);
if (KEY && storageKeyProblem) console.error("[BHW] " + storageKeyProblem);
const storage = storageReady ? createClient(URL_, KEY, { auth: { persistSession: false } }) : null;

// Upload a browser-only image and return its public URL (BHW can display it)
export async function dbUploadImage(dataUrl, folder) {
  if (!storage) throw new Error("Image uploads need VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env");
  const blob = dataUrlToBlob(dataUrl);
  const ext = (blob.type.split("/")[1] || "png").replace("jpeg", "jpg");
  const path = `${folder || "images"}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const res = await storage.storage.from(BUCKET).upload(path, blob, { contentType: blob.type, upsert: true, cacheControl: "31536000" });
  if (res.error) throw new Error(res.error.message);
  return storage.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
