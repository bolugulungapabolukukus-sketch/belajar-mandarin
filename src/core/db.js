// Penyimpanan IndexedDB (tanpa backend, tanpa login) + ekspor/impor JSON.

const DB_NAME = 'belajar-mandarin';
const DB_VERSION = 1;
export const STORES = {
  kv: 'k', // pengaturan, streak, progres
  cards: 'id', // status SRS per kartu
  errors: 'id', // daftar kelemahan
  quiz: 'unitId', // skor terbaik kuis per unit
  days: 'date', // statistik harian (menit, review)
  reviews: null, // log review (autoIncrement)
};

let dbp;
export function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, keyPath ? { keyPath } : { autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbp;
}

function tx(store, mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(store, mode);
        const s = t.objectStore(store);
        let result;
        const r = fn(s);
        if (r) r.onsuccess = () => (result = r.result);
        t.oncomplete = () => resolve(result);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      }),
  );
}

export const get = (store, key) => tx(store, 'readonly', (s) => s.get(key));
export const put = (store, value) => tx(store, 'readwrite', (s) => s.put(value));
export const all = (store) => tx(store, 'readonly', (s) => s.getAll());
export const clear = (store) => tx(store, 'readwrite', (s) => s.clear());
export const putMany = (store, values) =>
  tx(store, 'readwrite', (s) => {
    values.forEach((v) => s.put(v));
  });

export async function getKV(k, fallback = null) {
  const row = await get('kv', k);
  return row ? row.v : fallback;
}
export const setKV = (k, v) => put('kv', { k, v });

export async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist();
  } catch {
    /* abaikan */
  }
  return false;
}

// ---------- Ekspor / impor ----------
export const BACKUP_VERSION = 1;

export async function exportAll() {
  const data = {};
  for (const name of Object.keys(STORES)) data[name] = await all(name);
  return { app: 'belajar-mandarin', version: BACKUP_VERSION, exportedAt: new Date().toISOString(), data };
}

export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') return 'File bukan JSON backup yang valid.';
  if (obj.app !== 'belajar-mandarin') return 'File ini bukan backup aplikasi Belajar Mandarin.';
  if (typeof obj.version !== 'number' || obj.version > BACKUP_VERSION) return 'Versi backup tidak dikenali (lebih baru dari aplikasi ini).';
  if (!obj.data || typeof obj.data !== 'object') return 'Isi backup kosong atau rusak.';
  for (const name of Object.keys(STORES)) {
    if (!Array.isArray(obj.data[name])) return `Bagian "${name}" pada backup hilang atau rusak.`;
  }
  return null;
}

export async function importAll(obj) {
  const err = validateBackup(obj);
  if (err) throw new Error(err);
  for (const name of Object.keys(STORES)) {
    await clear(name);
    if (obj.data[name].length) await putMany(name, obj.data[name]);
  }
}

export async function resetAll() {
  for (const name of Object.keys(STORES)) await clear(name);
}
