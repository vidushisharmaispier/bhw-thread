// IndexedDB key/value storage (large quota, survives refresh). Falls back to localStorage.
const DB_NAME = "bhw-thread-builder";
const STORE = "kv";
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise(resolve => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}

export async function kvGet(key) {
  const db = await open();
  if (db) {
    const v = await new Promise(resolve => {
      try {
        const r = db.transaction(STORE, "readonly").objectStore(STORE).get(key);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => resolve(undefined);
      } catch { resolve(undefined); }
    });
    if (v !== undefined) return v;
  }
  try { return localStorage.getItem("bhw_" + key) ?? undefined; } catch { return undefined; }
}

export async function kvSet(key, value) {
  const db = await open();
  if (db) {
    const ok = await new Promise(resolve => {
      try {
        const tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(value, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
        tx.onabort = () => resolve(false);
      } catch { resolve(false); }
    });
    if (ok) return true;
  }
  try { localStorage.setItem("bhw_" + key, value); return true; } catch { return false; }
}
