// A short, most-recent-first list kept in localStorage as a JSON array.
// `accept(value)` returns the stored form of a value, or null when the value does not belong.

/** Valid entries only, without repeats, newest first, at most `max`. */
export function recentList(values, { accept, max }) {
  if (!Array.isArray(values)) return [];
  const result = new Set();
  for (const value of values) {
    const kept = accept(value);
    if (kept !== null) result.add(kept);
    if (result.size === max) break;
  }
  return [...result];
}

/** The list with `value` moved to the front. */
export const withRecent = (list, value, options) => recentList([value, ...list], options);

export function loadRecent(key, options, storage = localStorage) {
  try { return recentList(JSON.parse(storage.getItem(key)), options); }
  catch { return []; }
}

/** False when the browser refuses the write, for example because storage is full. */
export function saveRecent(key, list, storage = localStorage) {
  try { storage.setItem(key, JSON.stringify(list)); return true; }
  catch { return false; }
}
