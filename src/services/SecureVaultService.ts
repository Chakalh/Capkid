import { auth } from './firebase';

const VAULT_DB_NAME = 'capkid_secure_vault';
const VAULT_DB_VERSION = 1;
const VAULT_KEY_STORE = 'keys';
const VAULT_TOKEN_STORE = 'tokens';
const KEY_ID = 'device_master_key';
const SESSION_RECORD_ID = 'active_session';

export interface StoredRefreshBundle {
  sessionId: string;
  refreshToken: string;
  familyId: string;
  role: 'maman' | 'papa' | 'kid';
  uid: string;
}

export interface ActiveSessionInfo {
  sessionId: string;
  role: 'maman' | 'papa' | 'kid';
  deviceLabel: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
}

export interface ServerAuditEntry {
  id: string;
  timestamp: string;
  eventType: string;
  outcome: 'ALLOW' | 'DENY';
  actorHash: string;
  familyId: string;
  resourceId?: string;
  meta?: Record<string, string | number | boolean>;
}

export interface ServerPinVerifyResult {
  handledByServer: boolean;
  ok: boolean;
  tempLocked?: boolean;
  requiresFullReauth?: boolean;
  retryAfterSec?: number;
  attemptsRemaining?: number;
  error?: string;
}

// Short-lived Access Token is NEVER written to localStorage, sessionStorage, or disk.
let memoryAccessToken: string | null = null;
let memoryAccessExpMs = 0;
let memorySessionId: string | null = null;
let memoryBundle: StoredRefreshBundle | null = null;

interface NativeSecureStoragePlugin {
  get: (opts: { key: string }) => Promise<{ value?: string }>;
  set: (opts: { key: string; value: string }) => Promise<void>;
  remove: (opts: { key: string }) => Promise<void>;
}

function getNativeSecureStorage(): NativeSecureStoragePlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as unknown as {
    Capacitor?: {
      isNativePlatform?: () => boolean;
      Plugins?: Record<string, unknown>;
    };
  }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  const plugin = cap.Plugins?.SecureStoragePlugin as NativeSecureStoragePlugin | undefined;
  if (plugin && typeof plugin.get === 'function' && typeof plugin.set === 'function') {
    return plugin;
  }
  return null;
}

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(VAULT_DB_NAME, VAULT_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(VAULT_KEY_STORE)) {
          db.createObjectStore(VAULT_KEY_STORE);
        }
        if (!db.objectStoreNames.contains(VAULT_TOKEN_STORE)) {
          db.createObjectStore(VAULT_TOKEN_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbGet<T>(db: IDBDatabase, store: string, key: string): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readonly');
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbPut(db: IDBDatabase, store: string, key: string, value: unknown): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, 'readwrite');
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function idbClear(db: IDBDatabase): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([VAULT_KEY_STORE, VAULT_TOKEN_STORE], 'readwrite');
      tx.objectStore(VAULT_KEY_STORE).clear();
      tx.objectStore(VAULT_TOKEN_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function getOrCreateWebCryptoMasterKey(db: IDBDatabase): Promise<CryptoKey | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const existing = await idbGet<CryptoKey>(db, VAULT_KEY_STORE, KEY_ID);
  if (existing) return existing;
  try {
    // Non-extractable hardware/OS-backed WebCrypto key
    const generated = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    await idbPut(db, VAULT_KEY_STORE, KEY_ID, generated);
    return generated;
  } catch {
    return null;
  }
}

async function writeBundleToKeystore(bundle: StoredRefreshBundle): Promise<void> {
  memoryBundle = bundle;
  memorySessionId = bundle.sessionId;

  const native = getNativeSecureStorage();
  if (native) {
    try {
      await native.set({ key: SESSION_RECORD_ID, value: JSON.stringify(bundle) });
      return;
    } catch {
      // Fall through to WebCrypto vault
    }
  }

  const db = await openVaultDb();
  if (!db) return;
  const key = await getOrCreateWebCryptoMasterKey(db);
  if (!key) return;

  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(JSON.stringify(bundle));
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
    await idbPut(db, VAULT_TOKEN_STORE, SESSION_RECORD_ID, {
      iv: Array.from(iv),
      ciphertext: Array.from(new Uint8Array(ciphertext)),
    });
  } catch {
    // Keep memory-only fallback in restricted environments without plaintext storage
  }
}

function isValidStoredRefreshBundle(raw: unknown): raw is StoredRefreshBundle {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  const validRole = obj.role === 'maman' || obj.role === 'papa' || obj.role === 'kid';
  return (
    typeof obj.sessionId === 'string' &&
    obj.sessionId.startsWith('sess_') &&
    typeof obj.refreshToken === 'string' &&
    obj.refreshToken.length >= 32 &&
    typeof obj.familyId === 'string' &&
    obj.familyId.length > 0 &&
    obj.familyId !== 'famille-capkid-demo' &&
    typeof obj.uid === 'string' &&
    obj.uid.length > 0 &&
    validRole
  );
}

async function readBundleFromKeystore(): Promise<StoredRefreshBundle | null> {
  if (memoryBundle && isValidStoredRefreshBundle(memoryBundle)) {
    const activeUid = auth?.currentUser?.uid;
    if (!activeUid || memoryBundle.uid === activeUid) {
      return memoryBundle;
    }
    memoryBundle = null;
    memorySessionId = null;
  }

  const activeUid = auth?.currentUser?.uid;
  const native = getNativeSecureStorage();
  if (native) {
    try {
      const res = await native.get({ key: SESSION_RECORD_ID });
      if (res?.value) {
        const parsed = JSON.parse(res.value) as unknown;
        if (isValidStoredRefreshBundle(parsed) && (!activeUid || parsed.uid === activeUid)) {
          memoryBundle = parsed;
          memorySessionId = parsed.sessionId;
          return parsed;
        }
      }
    } catch {
      // Continue to WebCrypto vault check
    }
  }

  const db = await openVaultDb();
  if (!db || typeof crypto === 'undefined' || !crypto.subtle) return null;
  const key = await idbGet<CryptoKey>(db, VAULT_KEY_STORE, KEY_ID);
  const sealed = await idbGet<{ iv: number[]; ciphertext: number[] }>(
    db,
    VAULT_TOKEN_STORE,
    SESSION_RECORD_ID,
  );
  if (!key || !sealed) return null;

  try {
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(sealed.iv) },
      key,
      new Uint8Array(sealed.ciphertext),
    );
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as unknown;
    if (!isValidStoredRefreshBundle(parsed) || (activeUid && parsed.uid !== activeUid)) {
      return null;
    }
    memoryBundle = parsed;
    memorySessionId = parsed.sessionId;
    return parsed;
  } catch {
    return null;
  }
}

function detectClientDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Appareil CapKid';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone (Keychain / Safari)';
  if (/iPad/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints ?? 0) > 1)) {
    return 'iPad (Keychain / Safari)';
  }
  if (/Android/i.test(ua)) return 'Android (Keystore / Chrome)';
  if (/Macintosh/i.test(ua)) return 'Mac CapKid';
  return 'Navigateur CapKid';
}

export const SecureVaultService = {
  getCurrentSessionId(): string | null {
    return memorySessionId || memoryBundle?.sessionId || null;
  },

  async hasStoredRefreshSession(): Promise<boolean> {
    const bundle = await readBundleFromKeystore();
    return Boolean(bundle?.sessionId && bundle?.refreshToken);
  },

  async exchangeFirebaseTokenForSession(
    familyId: string,
    role: 'maman' | 'papa' | 'kid',
  ): Promise<boolean> {
    const user = auth?.currentUser;
    if (!user || !familyId || familyId === 'famille-capkid-demo') return false;

    try {
      const idToken = await user.getIdToken(true);
      if (!idToken) return false;

      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          familyId,
          role,
          deviceLabel: detectClientDeviceLabel(),
        }),
      });
      if (!res.ok) return false;
      const json = (await res.json()) as {
        sessionId?: string;
        accessToken?: string;
        refreshToken?: string;
        expiresInSec?: number;
      };
      if (!json.sessionId || !json.accessToken || !json.refreshToken) return false;

      memoryAccessToken = json.accessToken;
      memoryAccessExpMs = Date.now() + Math.max(60, (json.expiresInSec ?? 900) - 30) * 1000;
      await writeBundleToKeystore({
        sessionId: json.sessionId,
        refreshToken: json.refreshToken,
        familyId,
        role,
        uid: user.uid,
      });
      return true;
    } catch {
      return false;
    }
  },

  async refreshAccessToken(): Promise<string | null> {
    const bundle = await readBundleFromKeystore();
    if (!bundle) return null;

    try {
      const res = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: bundle.sessionId,
          refreshToken: bundle.refreshToken,
        }),
      });
      if (!res.ok) {
        if (res.status === 401) {
          await this.clearVault();
        }
        return null;
      }
      const json = (await res.json()) as {
        sessionId?: string;
        accessToken?: string;
        refreshToken?: string;
        expiresInSec?: number;
      };
      if (!json.accessToken || !json.refreshToken) return null;

      memoryAccessToken = json.accessToken;
      memoryAccessExpMs = Date.now() + Math.max(60, (json.expiresInSec ?? 900) - 30) * 1000;
      await writeBundleToKeystore({
        ...bundle,
        sessionId: json.sessionId || bundle.sessionId,
        refreshToken: json.refreshToken,
      });
      return memoryAccessToken;
    } catch {
      return null;
    }
  },

  async getValidBearerHeader(): Promise<string | null> {
    if (memoryAccessToken && Date.now() < memoryAccessExpMs) {
      return `Bearer ${memoryAccessToken}`;
    }
    const refreshed = await this.refreshAccessToken();
    if (refreshed) {
      return `Bearer ${refreshed}`;
    }
    const user = auth?.currentUser;
    if (user) {
      try {
        const fbToken = await user.getIdToken();
        if (fbToken) return `Bearer ${fbToken}`;
      } catch {
        return null;
      }
    }
    return null;
  },

  async setBackupPinOnServer(
    familyId: string,
    role: 'maman' | 'papa' | 'kid',
    pin: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const bearer = await this.getValidBearerHeader();
    if (!familyId || familyId === 'famille-capkid-demo') {
      return { ok: true };
    }
    if (!bearer) {
      if (auth?.currentUser || (await this.hasStoredRefreshSession())) {
        return {
          ok: false,
          error: 'Session expirée ou révoquée : reconnectez-vous avec Google ou Apple.',
        };
      }
      return { ok: true };
    }
    try {
      const res = await fetch('/api/auth/pin/set', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: bearer,
        },
        body: JSON.stringify({ familyId, role, pin }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        return { ok: false, error: json.error || 'Refus serveur lors de la mise à jour du PIN.' };
      }
      return { ok: true };
    } catch {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { ok: true };
      }
      return { ok: false, error: 'Impossible de synchroniser le code PIN avec le serveur.' };
    }
  },

  async verifyBackupPinOnServer(
    familyId: string,
    role: 'maman' | 'papa' | 'kid',
    pin: string,
  ): Promise<ServerPinVerifyResult> {
    if (!familyId || familyId === 'famille-capkid-demo') {
      return { handledByServer: false, ok: true };
    }
    const hadSession = Boolean(memorySessionId || memoryBundle || (await this.hasStoredRefreshSession()));
    const bearer = await this.getValidBearerHeader();
    if (!bearer) {
      if (hadSession || auth?.currentUser) {
        return {
          handledByServer: true,
          ok: false,
          requiresFullReauth: true,
          error: 'Session expirée ou révoquée : reconnexion complète Google ou Apple requise.',
        };
      }
      return { handledByServer: false, ok: true };
    }
    try {
      const res = await fetch('/api/auth/pin/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: bearer,
        },
        body: JSON.stringify({ familyId, role, pin }),
      });
      if (res.status === 404) {
        // Server has no record for this PIN yet (e.g. cold boot after OAuth)
        return { handledByServer: false, ok: true };
      }
      const json = (await res.json()) as {
        ok?: boolean;
        tempLocked?: boolean;
        requiresFullReauth?: boolean;
        retryAfterSec?: number;
        attemptsRemaining?: number;
        error?: string;
      };
      return {
        handledByServer: true,
        ok: Boolean(res.ok && json.ok),
        tempLocked: json.tempLocked,
        requiresFullReauth: json.requiresFullReauth,
        retryAfterSec: json.retryAfterSec,
        attemptsRemaining: json.attemptsRemaining,
        error: json.error,
      };
    } catch {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return { handledByServer: false, ok: true };
      }
      return {
        handledByServer: true,
        ok: false,
        error: 'Serveur de sécurité injoignable. Vérifiez votre connexion ou utilisez le mode hors ligne.',
      };
    }
  },

  async listActiveSessions(familyId: string): Promise<ActiveSessionInfo[]> {
    const bearer = await this.getValidBearerHeader();
    if (!bearer || !familyId || familyId === 'famille-capkid-demo') return [];
    try {
      const res = await fetch(`/api/auth/sessions?familyId=${encodeURIComponent(familyId)}`, {
        headers: { Authorization: bearer },
        cache: 'no-store',
      });
      if (!res.ok) return [];
      const json = (await res.json()) as { sessions?: ActiveSessionInfo[] };
      return json.sessions ?? [];
    } catch {
      return [];
    }
  },

  async revokeSession(familyId: string, sessionId?: string, all = false): Promise<number> {
    const bearer = await this.getValidBearerHeader();
    if (!bearer || !familyId || familyId === 'famille-capkid-demo') return 0;
    try {
      const res = await fetch('/api/auth/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: bearer,
        },
        body: JSON.stringify({ familyId, sessionId, all }),
      });
      if (!res.ok) return 0;
      const json = (await res.json()) as { revokedCount?: number };
      if (all || (sessionId && sessionId === this.getCurrentSessionId())) {
        await this.clearVault();
      }
      return json.revokedCount ?? 0;
    } catch {
      return 0;
    }
  },

  async fetchAuditLogs(familyId: string): Promise<ServerAuditEntry[]> {
    const bearer = await this.getValidBearerHeader();
    if (!bearer || !familyId || familyId === 'famille-capkid-demo') return [];
    try {
      const res = await fetch(`/api/audit/logs?familyId=${encodeURIComponent(familyId)}`, {
        headers: { Authorization: bearer },
        cache: 'no-store',
      });
      if (!res.ok) return [];
      const json = (await res.json()) as { logs?: ServerAuditEntry[] };
      return json.logs ?? [];
    } catch {
      return [];
    }
  },

  async exportServerRgpdData(familyId: string): Promise<Record<string, unknown> | null> {
    const bearer = await this.getValidBearerHeader();
    if (!bearer || !familyId || familyId === 'famille-capkid-demo') return null;
    try {
      const res = await fetch(`/api/rgpd/export?familyId=${encodeURIComponent(familyId)}`, {
        headers: { Authorization: bearer },
        cache: 'no-store',
      });
      if (!res.ok) return null;
      return (await res.json()) as Record<string, unknown>;
    } catch {
      return null;
    }
  },

  async eraseServerRgpdData(familyId: string): Promise<{ ok: boolean; deletedDocuments: number }> {
    const bearer = await this.getValidBearerHeader();
    if (!bearer || !familyId || familyId === 'famille-capkid-demo') {
      return { ok: true, deletedDocuments: 0 };
    }
    try {
      const res = await fetch('/api/rgpd/erase', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: bearer,
        },
        body: JSON.stringify({ familyId }),
      });
      if (!res.ok) return { ok: false, deletedDocuments: 0 };
      const json = (await res.json()) as { deletedDocuments?: number };
      return { ok: true, deletedDocuments: json.deletedDocuments ?? 0 };
    } catch {
      return { ok: false, deletedDocuments: 0 };
    }
  },

  async clearVault(): Promise<void> {
    memoryAccessToken = null;
    memoryAccessExpMs = 0;
    memorySessionId = null;
    memoryBundle = null;

    const native = getNativeSecureStorage();
    if (native) {
      try {
        await native.remove({ key: SESSION_RECORD_ID });
      } catch {
        // Ignore
      }
    }
    const db = await openVaultDb();
    if (db) {
      await idbClear(db);
    }
  },
};
