import type { CapKidPersistedData } from '../types/capkid';
import { sanitizeSyncPayload } from './SecuritySanitizer';
import { sanitizeSnapshotForLocalStore } from './StorageService';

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

export const OfflineDbService = {
  async saveSnapshot(data: CapKidPersistedData): Promise<void> {
    const db = await openDb();
    if (!db) return;
    const sanitized = sanitizeSnapshotForLocalStore(data);
    try {
      const tx = db.transaction([STORE_SNAPSHOT, 'routines', 'events', 'inbox'], 'readwrite');
      tx.objectStore(STORE_SNAPSHOT).put({
        id: 'primary',
        updatedAt: new Date().toISOString(),
        data: sanitized,
      });

      const routineStore = tx.objectStore('routines');
      routineStore.clear();
      Object.values(sanitized.routines)
        .flat()
        .forEach((step) => routineStore.put(step));

      const eventStore = tx.objectStore('events');
      eventStore.clear();
      sanitized.events.forEach((ev) => eventStore.put(ev));

      const inboxStore = tx.objectStore('inbox');
      inboxStore.clear();
      sanitized.inbox.forEach((item) => inboxStore.put(item));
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
          const rec = req.result as { data?: unknown } | undefined;
          const verified = rec?.data ? sanitizeSyncPayload(rec.data) : null;
          resolve(verified ? sanitizeSnapshotForLocalStore(verified) : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  },

  async eraseAll(): Promise<void> {
    const db = await openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction([STORE_SNAPSHOT, 'routines', 'events', 'inbox'], 'readwrite');
          tx.objectStore(STORE_SNAPSHOT).clear();
          tx.objectStore('routines').clear();
          tx.objectStore('events').clear();
          tx.objectStore('inbox').clear();
          tx.oncomplete = () => {
            db.close();
            resolve();
          };
          tx.onerror = () => {
            db.close();
            resolve();
          };
        } catch {
          db.close();
          resolve();
        }
      });
    }
    if (typeof indexedDB !== 'undefined') {
      await new Promise<void>((resolve) => {
        try {
          const del = indexedDB.deleteDatabase(DB_NAME);
          del.onsuccess = () => resolve();
          del.onerror = () => resolve();
          del.onblocked = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  },
};
