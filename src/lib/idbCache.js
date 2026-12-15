/**
 * Lightweight zero-dependency IndexedDB cache for full AFL match box scores.
 * Prevents localStorage quota exhaustion (~5MB limit) and keeps full match stats
 * available instantaneously even offline (e.g. at the footy or on patchy mobile reception).
 */

const DB_NAME = "afl_brownlow_2027_idb";
const DB_VERSION = 1;
const STORE_MATCH_STATS = "match_stats";

let dbPromise = null;

function openDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_MATCH_STATS)) {
          db.createObjectStore(STORE_MATCH_STATS, { keyPath: "match_id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function readAllIdbMatchStats() {
  const db = await openDb();
  if (!db) return {};
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MATCH_STATS, "readonly");
      const store = tx.objectStore(STORE_MATCH_STATS);
      const req = store.getAll();
      req.onsuccess = () => {
        const map = {};
        (req.result || []).forEach((row) => {
          if (row?.match_id) map[row.match_id] = row;
        });
        resolve(map);
      };
      req.onerror = () => resolve({});
    } catch {
      resolve({});
    }
  });
}

export async function putIdbMatchStats(rowsMapOrArray) {
  const db = await openDb();
  if (!db) return;
  const rows = Array.isArray(rowsMapOrArray)
    ? rowsMapOrArray
    : Object.values(rowsMapOrArray || {});
  const fullRows = rows.filter(
    (r) => r?.match_id && Array.isArray(r.players) && r.players.length > 0
  );
  if (!fullRows.length) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MATCH_STATS, "readwrite");
      const store = tx.objectStore(STORE_MATCH_STATS);
      fullRows.forEach((row) => {
        store.put({ ...row, _summaryOnly: false });
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearIdbMatchStats() {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MATCH_STATS, "readwrite");
      tx.objectStore(STORE_MATCH_STATS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
