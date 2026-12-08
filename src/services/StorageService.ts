import { createInitialCapKidData } from '../data/schoolHolidays';
import { generatePinSalt, hashPinSync } from './PinCrypto';
import { getDefaultSdkForPlatform } from './WatchNotificationService';
import type { CapKidPersistedData, ChildAccount, UserProfile } from '../types/capkid';

const STORAGE_KEY = 'capkid_secure_state_v1';
const SECRET_SALT = 'CapKid-nRF52840-LocalStore';

function hasLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function scrubProfilePin<T extends Pick<UserProfile, 'pin' | 'pinHash' | 'pinSalt'>>(profile: T): T {
  if (profile.pinHash && profile.pinSalt) {
    return { ...profile, pin: '' };
  }
  if (profile.pin && /^\d{4}$/.test(profile.pin.trim())) {
    const salt = generatePinSalt();
    return {
      ...profile,
      pin: '',
      pinSalt: salt,
      pinHash: hashPinSync(profile.pin.trim(), salt),
    };
  }
  return { ...profile, pin: '' };
}

export function sanitizeSnapshotForLocalStore(data: CapKidPersistedData): CapKidPersistedData {
  return {
    ...data,
    parents: {
      maman: scrubProfilePin(data.parents.maman),
      papa: scrubProfilePin(data.parents.papa),
    },
    kids: data.kids.map((k): ChildAccount => scrubProfilePin(k)),
    // Never persist inline raw document preview payloads when backed by vaultDocId
    inbox: data.inbox.map((item) =>
      item.vaultDocId ? { ...item, filePreviewUrl: undefined } : item,
    ),
  };
}

function encodePayload(json: string): string {
  const bytes = new TextEncoder().encode(json);
  const saltBytes = new TextEncoder().encode(SECRET_SALT);
  const xored = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    xored[i] = bytes[i] ^ saltBytes[i % saltBytes.length];
  }
  let bin = '';
  for (let i = 0; i < xored.length; i++) {
    bin += String.fromCharCode(xored[i]);
  }
  return typeof btoa === 'function' ? btoa(bin) : Buffer.from(xored).toString('base64');
}

function decodePayload(encoded: string): string {
  const saltBytes = new TextEncoder().encode(SECRET_SALT);
  let xored: Uint8Array;
  if (typeof atob === 'function') {
    const bin = atob(encoded);
    xored = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      xored[i] = bin.charCodeAt(i);
    }
  } else {
    xored = new Uint8Array(Buffer.from(encoded, 'base64'));
  }
  const bytes = new Uint8Array(xored.length);
  for (let i = 0; i < xored.length; i++) {
    bytes[i] = xored[i] ^ saltBytes[i % saltBytes.length];
  }
  return new TextDecoder().decode(bytes);
}

export const StorageService = {
  encodePayload,
  decodePayload,
  sanitizeSnapshotForLocalStore,

  load(): CapKidPersistedData {
    const defaults = createInitialCapKidData();
    if (!hasLocalStorage()) {
      return defaults;
    }
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(decodePayload(raw)) as Partial<CapKidPersistedData>;
      if (!parsed || !parsed.parents || !parsed.routines) {
        return defaults;
      }
      const primaryKidId = parsed.kids?.[0]?.id || defaults.kids[0].id;
      const normalizeSteps = (steps: typeof defaults.routines.matin | undefined, fallback: typeof defaults.routines.matin) =>
        (steps ?? fallback).map((st) => ({
          ...st,
          kidId: st.kidId || primaryKidId,
        }));

      const mamanMerged: UserProfile = {
        ...defaults.parents.maman,
        ...parsed.parents.maman,
        firstLoginDone: Boolean(
          parsed.parents.maman?.firstLoginDone &&
            (parsed.parents.maman?.firebaseUid || parsed.parents.maman?.oauthEmail),
        ),
      };
      const papaMerged: UserProfile = {
        ...defaults.parents.papa,
        ...parsed.parents.papa,
        firstLoginDone: Boolean(
          parsed.parents.papa?.firstLoginDone &&
            (parsed.parents.papa?.firebaseUid || parsed.parents.papa?.oauthEmail),
        ),
      };

      const merged: CapKidPersistedData = {
        ...defaults,
        ...parsed,
        kids: (parsed.kids ?? defaults.kids).map((k) => scrubProfilePin(k)),
        routines: {
          matin: normalizeSteps(parsed.routines.matin, defaults.routines.matin),
          apres_ecole: normalizeSteps(parsed.routines.apres_ecole, defaults.routines.apres_ecole),
          soir: normalizeSteps(parsed.routines.soir, defaults.routines.soir),
        },
        parents: {
          maman: scrubProfilePin(mamanMerged),
          papa: scrubProfilePin(papaMerged),
        },
        settings: {
          ...defaults.settings,
          ...(parsed.settings ?? {}),
        },
        bleUuids: {
          timerService: parsed.bleUuids?.timerService || defaults.bleUuids.timerService,
          timerSetSeconds: parsed.bleUuids?.timerSetSeconds || defaults.bleUuids.timerSetSeconds,
          timerControl: parsed.bleUuids?.timerControl || defaults.bleUuids.timerControl,
          telemetry: parsed.bleUuids?.telemetry || defaults.bleUuids.telemetry,
          buzzerControl: parsed.bleUuids?.buzzerControl || defaults.bleUuids.buzzerControl,
          braceletService: parsed.bleUuids?.braceletService || defaults.bleUuids.braceletService,
          hapticTrigger: parsed.bleUuids?.hapticTrigger || defaults.bleUuids.hapticTrigger,
          buttonAck: parsed.bleUuids?.buttonAck || defaults.bleUuids.buttonAck,
        },
        buzzerConfig: {
          ...defaults.buzzerConfig,
          ...(parsed.buzzerConfig ?? {}),
        },
        devices: (parsed.devices ?? defaults.devices).map((d) => ({
          ...d,
          sdkConfig: d.sdkConfig ?? getDefaultSdkForPlatform(d.platform),
        })),
      };
      return sanitizeSnapshotForLocalStore(merged);
    } catch {
      return defaults;
    }
  },

  save(data: CapKidPersistedData): void {
    if (!hasLocalStorage()) return;
    try {
      const sanitized = sanitizeSnapshotForLocalStore(data);
      const encoded = encodePayload(JSON.stringify(sanitized));
      window.localStorage.setItem(STORAGE_KEY, encoded);
    } catch {
      // Ignore quota errors in restricted sandboxes
    }
  },

  clear(): void {
    if (!hasLocalStorage()) return;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  },
};
