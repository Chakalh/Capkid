import type { CapKidPersistedData } from '../types/capkid';

const DB_NAME = 'capkid_offline_db';
const DB_VERSION = 1;
const STORE_SNAPSHOT = 'snapshots';

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_SNAPSHOT)) {
          db.createObjectStore(STORE_SNAPSHOT, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('routines')) {
          db.createObjectStore('routines', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('events')) {
          db.createObjectStore('events', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('inbox')) {
          db.createObjectStore('inbox', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Structured IndexedDB offline storage (web counterpart to Drift/SQLite tables)
 * for routines, events, inbox, and family snapshot caching.
 */
export const OfflineDbService = {
  async saveSnapshot(data: CapKidPersistedData): Promise<void> {
    const db = await openDb();
    if (!db) return;
    try {
      const tx = db.transaction([STORE_SNAPSHOT, 'routines', 'events', 'inbox'], 'readwrite');
      tx.objectStore(STORE_SNAPSHOT).put({
        id: 'primary',
        updatedAt: new Date().toISOString(),
        data,
      });

      const routineStore = tx.objectStore('routines');
      routineStore.clear();
      Object.values(data.routines)
        .flat()
        .forEach((step) => routineStore.put(step));

      const eventStore = tx.objectStore('events');
      eventStore.clear();
      data.events.forEach((ev) => eventStore.put(ev));

      const inboxStore = tx.objectStore('inbox');
      inboxStore.clear();
      data.inbox.forEach((item) => inboxStore.put(item));
    } catch {
      // Ignore transactional edge cases in private browsing
    }
  },

  async loadSnapshot(): Promise<CapKidPersistedData | null> {
    const db = await openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE_SNAPSHOT, 'readonly');
        const req = tx.objectStore(STORE_SNAPSHOT).get('primary');
        req.onsuccess = () => {
          const rec = req.result as { data?: CapKidPersistedData } | undefined;
          resolve(rec?.data ?? null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  },
};
