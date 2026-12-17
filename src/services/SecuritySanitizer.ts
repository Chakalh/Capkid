import type { CapKidPersistedData } from '../types/capkid';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_DATA_URL_LENGTH = 2_500_000;

export const ALLOWED_DOC_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'application/pdf',
]);

const SAFE_RASTER_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

const FORBIDDEN_SYNC_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isSafeImageDataUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (url.length === 0 || url.length > MAX_IMAGE_DATA_URL_LENGTH) return false;
  return SAFE_RASTER_DATA_URL_RE.test(url.trim());
}

/**
 * Strictly accepts RFC 1918 private LAN IPv4 addresses (10/8, 172.16-31/12, 192.168/16)
 * or valid mDNS hostnames (*.local). Loopback (127/8, localhost), link-local / cloud
 * metadata (169.254/16), 0.0.0.0, CGNAT, and public routable hosts are rejected.
 */
export function isLocalOrPrivateHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase();
  if (!lower) return false;

  if (/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.local$/.test(lower)) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (!ipv4Match) return false;
  const octets = ipv4Match.slice(1).map((n) => Number(n));
  if (octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) return false;
  const [a, b] = octets;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function sanitizeWifiProbeInput(rawInput: string): {
  valid: boolean;
  displayTarget: string;
  urls: string[];
  reason?: string;
} {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 253) {
    return {
      valid: false,
      displayTarget: '',
      urls: [],
      reason: 'Saisissez une adresse IP locale (ex. 192.168.1.45) ou un nom mDNS (.local).',
    };
  }

  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      displayTarget: '',
      urls: [],
      reason: 'Adresse Wi-Fi invalide (espaces non autorisés).',
    };
  }

  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  if (hasExplicitScheme && !/^https?:\/\//i.test(trimmed)) {
    return {
      valid: false,
      displayTarget: '',
      urls: [],
      reason: 'Protocole non autorisé (seuls http:// et https:// sont acceptés).',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(hasExplicitScheme ? trimmed : `http://${trimmed}`);
  } catch {
    return {
      valid: false,
      displayTarget: '',
      urls: [],
      reason: 'Format d’adresse Wi-Fi invalide.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      displayTarget: '',
      urls: [],
      reason: 'Identifiants dans l’URL non autorisés.',
    };
  }

  if (parsed.search || parsed.hash || (parsed.pathname && parsed.pathname !== '/' && parsed.pathname !== '/status')) {
    return {
      valid: false,
      displayTarget: '',
      urls: [],
      reason: 'Chemin, paramètres ou fragments non autorisés dans l’adresse Wi-Fi.',
    };
  }

  if (!parsed.hostname || !/^[a-zA-Z0-9.-]+$/.test(parsed.hostname)) {
    return {
      valid: false,
      displayTarget: '',
      urls: [],
      reason: 'Nom d’hôte Wi-Fi invalide.',
    };
  }

  if (!isLocalOrPrivateHost(parsed.hostname)) {
    return {
      valid: false,
      displayTarget: '',
      urls: [],
      reason:
        'Adresse refusée : seules les IP locales privées (192.168.x.x, 10.x.x.x, 172.16-31.x.x) et noms .local sont autorisés.',
    };
  }

  if (parsed.port) {
    const portNum = Number(parsed.port);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return {
        valid: false,
        displayTarget: '',
        urls: [],
        reason: 'Port réseau invalide.',
      };
    }
  }

  const hostWithPort = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
  if (hasExplicitScheme) {
    return {
      valid: true,
      displayTarget: hostWithPort,
      urls: [`${parsed.protocol}//${hostWithPort}`],
    };
  }

  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  return {
    valid: true,
    displayTarget: hostWithPort,
    urls: isHttpsPage
      ? [`https://${hostWithPort}`, `http://${hostWithPort}`]
      : [`http://${hostWithPort}`, `https://${hostWithPort}`],
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_FAMILY_MODES = new Set(['together', 'alternating']);
const VALID_CUSTODY_PARENTS = new Set(['Maman', 'Papa']);
const VALID_SCHOOL_ZONES = new Set(['Zone A', 'Zone B', 'Zone C']);
const VALID_WATCH_PRIVACY = new Set(['complet', 'discret', 'prive']);
const VALID_THEMES = new Set(['light', 'dark']);

export function sanitizeHttpUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 500 || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname || parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function hasForbiddenKeysDeep(value: unknown, depth = 0): boolean {
  if (depth > 8 || !value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasForbiddenKeysDeep(item, depth + 1));
  }
  const obj = value as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_SYNC_KEYS.has(key)) return true;
    if (Object.prototype.hasOwnProperty.call(obj, key) && hasForbiddenKeysDeep(obj[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

export function sanitizeSyncPayload(payload: unknown): CapKidPersistedData | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }
  if (hasForbiddenKeysDeep(payload)) {
    return null;
  }
  const candidate = payload as Record<string, unknown>;

  if (
    !candidate.parents ||
    typeof candidate.parents !== 'object' ||
    Array.isArray(candidate.parents) ||
    !candidate.settings ||
    typeof candidate.settings !== 'object' ||
    Array.isArray(candidate.settings) ||
    !candidate.routines ||
    typeof candidate.routines !== 'object' ||
    Array.isArray(candidate.routines) ||
    !Array.isArray(candidate.kids) ||
    !Array.isArray(candidate.events) ||
    !Array.isArray(candidate.devices) ||
    !Array.isArray(candidate.inbox) ||
    !Array.isArray(candidate.kidActivities) ||
    !candidate.bleUuids ||
    typeof candidate.bleUuids !== 'object' ||
    Array.isArray(candidate.bleUuids) ||
    !candidate.buzzerConfig ||
    typeof candidate.buzzerConfig !== 'object' ||
    Array.isArray(candidate.buzzerConfig) ||
    !candidate.vibConfigs ||
    typeof candidate.vibConfigs !== 'object' ||
    Array.isArray(candidate.vibConfigs)
  ) {
    return null;
  }

  const parents = candidate.parents as Record<string, unknown>;
  if (
    !parents.maman ||
    typeof parents.maman !== 'object' ||
    Array.isArray(parents.maman) ||
    !parents.papa ||
    typeof parents.papa !== 'object' ||
    Array.isArray(parents.papa)
  ) {
    return null;
  }

  const bleRaw = candidate.bleUuids as Record<string, unknown>;
  for (const key of [
    'timerService',
    'timerSetSeconds',
    'timerControl',
    'telemetry',
    'buzzerControl',
    'braceletService',
    'hapticTrigger',
    'buttonAck',
  ]) {
    const val = bleRaw[key];
    if (typeof val !== 'string' || !UUID_RE.test(val.trim())) {
      return null;
    }
  }

  const raw = candidate as unknown as CapKidPersistedData;

  const sanitizedSettings = {
    ...raw.settings,
    familyId:
      typeof raw.settings.familyId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(raw.settings.familyId.trim())
        ? raw.settings.familyId.trim()
        : 'famille-capkid-demo',
    familyMode: VALID_FAMILY_MODES.has(raw.settings.familyMode) ? raw.settings.familyMode : 'together',
    custodyParent: VALID_CUSTODY_PARENTS.has(raw.settings.custodyParent) ? raw.settings.custodyParent : 'Maman',
    schoolZone: VALID_SCHOOL_ZONES.has(raw.settings.schoolZone) ? raw.settings.schoolZone : 'Zone C',
    watchPrivacy: VALID_WATCH_PRIVACY.has(raw.settings.watchPrivacy) ? raw.settings.watchPrivacy : 'discret',
    theme: VALID_THEMES.has(raw.settings.theme) ? raw.settings.theme : 'light',
  };

  const sanitizedInbox = raw.inbox.slice(0, 200).map((item) => ({
    ...item,
    text: typeof item.text === 'string' ? item.text.slice(0, 500) : '',
    fileName: typeof item.fileName === 'string' ? item.fileName.slice(0, 160) : undefined,
    mimeType:
      typeof item.mimeType === 'string' && ALLOWED_DOC_MIME_TYPES.has(item.mimeType.trim().toLowerCase())
        ? item.mimeType.trim().toLowerCase()
        : undefined,
    filePreviewUrl:
      !item.vaultDocId && isSafeImageDataUrl(item.filePreviewUrl) ? item.filePreviewUrl : undefined,
  }));

  const sanitizedDevices = raw.devices.slice(0, 24).map((device) => {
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
    parents: {
      maman: { ...raw.parents.maman, pin: '' },
      papa: { ...raw.parents.papa, pin: '' },
    },
    kids: raw.kids.slice(0, 12).map((k) => ({ ...k, pin: '' })),
    settings: sanitizedSettings,
    bleUuids: raw.bleUuids,
    buzzerConfig: raw.buzzerConfig,
    vibConfigs: raw.vibConfigs,
    events: raw.events.slice(0, 200),
    routines: {
      matin: Array.isArray(raw.routines.matin) ? raw.routines.matin.slice(0, 60) : [],
      apres_ecole: Array.isArray(raw.routines.apres_ecole) ? raw.routines.apres_ecole.slice(0, 60) : [],
      soir: Array.isArray(raw.routines.soir) ? raw.routines.soir.slice(0, 60) : [],
    },
    kidActivities: raw.kidActivities.slice(0, 200),
    devices: sanitizedDevices,
    inbox: sanitizedInbox,
  };
}
