import { compare, maxBytes, sha, validTag, validHash } from './release-feed.js';

// Dedicated per-path database. Update the two newest verified versions in a
// single transaction, including when multiple tabs finish in reverse order.
export type Snapshot = { version: string; bytes: ArrayBuffer; hash: string };
export function snapshots(incoming?: Snapshot): Promise<Snapshot[]> {
  const cacheName = 'physics-tower-h5-v1:' + new URL('./', location.href).pathname;
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(cacheName, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('builds', { keyPath: 'version' });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('builds', incoming ? 'readwrite' : 'readonly');
        const store = tx.objectStore('builds');
        const request = incoming ? store.getAllKeys() : store.getAll();
        if (incoming)
          request.onsuccess = () => {
            const keys = request.result.filter(
              (v): v is string => typeof v === 'string' && validTag.test(v),
            );
            if (!keys.includes(incoming.version)) keys.push(incoming.version);
            keys.sort((a, b) => compare(b, a));
            if (keys.slice(0, 2).includes(incoming.version)) {
              store.put({ version: incoming.version, bytes: incoming.bytes, hash: incoming.hash });
            }
            for (const version of keys.slice(2)) store.delete(version);
          };
        tx.oncomplete = () => resolve(incoming ? [] : (request.result as Snapshot[]));
        tx.onabort = () => reject(tx.error);
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}
export async function cachedGame(base: string) {
  const rows = (await snapshots())
    .filter(
      (r) =>
        typeof r?.version === 'string' &&
        validTag.test(r.version) &&
        compare(r.version, base) > 0 &&
        typeof r.hash === 'string' &&
        validHash.test(r.hash) &&
        r.bytes instanceof ArrayBuffer &&
        r.bytes.byteLength > 0 &&
        r.bytes.byteLength <= maxBytes,
    )
    .sort((a, b) => compare(b.version, a.version));
  for (const row of rows) {
    if ((await sha(row.bytes)) === row.hash) return { ...row, source: 'cache' };
  }
  return { version: base, source: 'local' };
}
