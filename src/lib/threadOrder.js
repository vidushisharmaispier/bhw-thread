// Your own order for an account's saved threads (drag up/down in "Saved threads").
// The order is a list of thread ids stored with the account (account.threadOrder), so it syncs to the
// database with the account's other settings. Threads that aren't in the list yet (new saves) come first,
// newest first; the rest follow in your order.

const byDate = (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt);

export function orderThreads(entries, order) {
  const pos = new Map((Array.isArray(order) ? order : []).map((id, i) => [id, i]));
  const fresh = entries.filter(e => !pos.has(e.id)).sort(byDate);
  const placed = entries.filter(e => pos.has(e.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id));
  return [...fresh, ...placed];
}

// Move dragId next to targetId (before it, or after it when after=true). Returns a new id list.
export function moveId(ids, dragId, targetId, after = false) {
  if (dragId === targetId || !ids.includes(dragId) || !ids.includes(targetId)) return ids;
  const out = ids.filter(id => id !== dragId);
  const at = out.indexOf(targetId) + (after ? 1 : 0);
  out.splice(at, 0, dragId);
  return out;
}
