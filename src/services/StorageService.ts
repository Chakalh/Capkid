import { createInitialCapKidData } from '../data/schoolHolidays';
import { generatePinSalt, hashPinSync } from './PinCrypto';
import {
  ALLOWED_DOC_MIME_TYPES,
  hasForbiddenKeysDeep,
  isSafeImageDataUrl,
  sanitizeSyncPayload,
  sanitizeWifiProbeInput,
} from './SecuritySanitizer';
import { getDefaultSdkForPlatform } from './WatchNotificationService';
import type { CapKidPersistedData, ChildAccount, UserProfile } from '../types/capkid';

const STORAGE_KEY = 'capkid_secure_state_v1';
const SECRET_SALT = 'CapKid-nRF52840-LocalStore';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const safeInbox = data.inbox.map((item) => {
    const safeMime =
      typeof item.mimeType === 'string' && ALLOWED_DOC_MIME_TYPES.has(item.mimeType.trim().toLowerCase())
        ? item.mimeType.trim().toLowerCase()
        : undefined;
    const safePreview =
      !item.vaultDocId && isSafeImageDataUrl(item.filePreviewUrl) ? item.filePreviewUrl : undefined;
    return {
      ...item,
      text: typeof item.text === 'string' ? item.text.slice(0, 500) : '',
      fileName: typeof item.fileName === 'string' ? item.fileName.slice(0, 160) : undefined,
      mimeType: safeMime,
      filePreviewUrl: safePreview,
    };
  });

  const safeDevices = data.devices.map((device) => {
    if (
      device.transport === 'Wi-Fi' &&
      device.addressOrEndpoint &&
      device.addressOrEndpoint !== 'phone-notification-bridge' &&
      !/^relay:[A-Z0-9]{6}$/i.test(device.addressOrEndpoint)
    ) {
      const check = sanitizeWifiProbeInput(device.addressOrEndpoint);
      return {
        ...device,
        addressOrEndpoint: check.valid ? check.displayTarget : undefined,
      };
    }
    return device;
  });

  return {
    ...data,
    parents: {
      maman: scrubProfilePin(data.parents.maman),
      papa: scrubProfilePin(data.parents.papa),
    },
    kids: data.kids.map((k): ChildAccount => scrubProfilePin(k)),
    devices: safeDevices,
    inbox: safeInbox,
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
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || hasForbiddenKeysDeep(parsed)) {
        return defaults;
      }
      if (!parsed.parents || !parsed.routines) {
        return defaults;
      }
      const primaryKidId = parsed.kids?.[0]?.id || defaults.kids[0].id;
      const normalizeSteps = (steps: typeof defaults.routines.matin | undefined, fallback: typeof defaults.routines.matin) =>
        (Array.isArray(steps) ? steps : fallback).map((st) => ({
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

      const pickUuid = (val: unknown, fallback: string) =>
        typeof val === 'string' && UUID_RE.test(val.trim()) ? val.trim() : fallback;

      const merged: CapKidPersistedData = {
        ...defaults,
        ...parsed,
        kids: (Array.isArray(parsed.kids) ? parsed.kids : defaults.kids).map((k) => scrubProfilePin(k)),
        events: Array.isArray(parsed.events) ? parsed.events : defaults.events,
        kidActivities: Array.isArray(parsed.kidActivities) ? parsed.kidActivities : defaults.kidActivities,
        inbox: Array.isArray(parsed.inbox) ? parsed.inbox : defaults.inbox,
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
          timerService: pickUuid(parsed.bleUuids?.timerService, defaults.bleUuids.timerService),
          timerSetSeconds: pickUuid(parsed.bleUuids?.timerSetSeconds, defaults.bleUuids.timerSetSeconds),
          timerControl: pickUuid(parsed.bleUuids?.timerControl, defaults.bleUuids.timerControl),
          telemetry: pickUuid(parsed.bleUuids?.telemetry, defaults.bleUuids.telemetry),
          buzzerControl: pickUuid(parsed.bleUuids?.buzzerControl, defaults.bleUuids.buzzerControl),
          braceletService: pickUuid(parsed.bleUuids?.braceletService, defaults.bleUuids.braceletService),
          hapticTrigger: pickUuid(parsed.bleUuids?.hapticTrigger, defaults.bleUuids.hapticTrigger),
          buttonAck: pickUuid(parsed.bleUuids?.buttonAck, defaults.bleUuids.buttonAck),
        },
        buzzerConfig: {
          ...defaults.buzzerConfig,
          ...(parsed.buzzerConfig ?? {}),
        },
        devices: (Array.isArray(parsed.devices) ? parsed.devices : defaults.devices).map((d) => ({
          ...d,
          sdkConfig: d.sdkConfig ?? getDefaultSdkForPlatform(d.platform),
        })),
      };
      const sanitized = sanitizeSyncPayload(sanitizeSnapshotForLocalStore(merged));
      return sanitized ? sanitizeSnapshotForLocalStore(sanitized) : defaults;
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
