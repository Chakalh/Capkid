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

export function isSafeImageDataUrl(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  if (url.length === 0 || url.length > MAX_IMAGE_DATA_URL_LENGTH) return false;
  return SAFE_RASTER_DATA_URL_RE.test(url.trim());
}

export function isLocalOrPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (lower === 'localhost' || lower === '127.0.0.1' || lower.endsWith('.local')) {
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
  if (a === 127) return true;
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

  if (!parsed.hostname || !/^[a-zA-Z0-9.-]+$/.test(parsed.hostname)) {
    return {
      valid: false,
      displayTarget: '',
      urls: [],
      reason: 'Nom d’hôte Wi-Fi invalide.',
    };
  }

  const hostWithPort = parsed.port ? `${parsed.hostname}:${parsed.port}` : parsed.hostname;
  const isLocal = isLocalOrPrivateHost(parsed.hostname);

  if (hasExplicitScheme) {
    if (parsed.protocol === 'http:' && !isLocal) {
      return {
        valid: false,
        displayTarget: '',
        urls: [],
        reason: 'HTTP non chiffré autorisé uniquement sur le réseau local (IP privée ou .local).',
      };
    }
    return {
      valid: true,
      displayTarget: hostWithPort,
      urls: [`${parsed.protocol}//${hostWithPort}`],
    };
  }

  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  if (!isLocal) {
    return {
      valid: true,
      displayTarget: hostWithPort,
      urls: [`https://${hostWithPort}`],
    };
  }

  return {
    valid: true,
    displayTarget: hostWithPort,
    urls: isHttpsPage
      ? [`https://${hostWithPort}`, `http://${hostWithPort}`]
      : [`http://${hostWithPort}`, `https://${hostWithPort}`],
  };
}

export function sanitizeSyncPayload(payload: unknown): CapKidPersistedData | null {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return null;
  }
  const candidate = payload as Record<string, unknown>;

  if (
    !candidate.parents ||
    typeof candidate.parents !== 'object' ||
    !candidate.settings ||
    typeof candidate.settings !== 'object' ||
    !candidate.routines ||
    typeof candidate.routines !== 'object' ||
    !Array.isArray(candidate.kids) ||
    !Array.isArray(candidate.events) ||
    !Array.isArray(candidate.devices) ||
    !Array.isArray(candidate.inbox) ||
    !Array.isArray(candidate.kidActivities) ||
    !candidate.bleUuids ||
    typeof candidate.bleUuids !== 'object' ||
    !candidate.buzzerConfig ||
    typeof candidate.buzzerConfig !== 'object' ||
    !candidate.vibConfigs ||
    typeof candidate.vibConfigs !== 'object'
  ) {
    return null;
  }

  const parents = candidate.parents as Record<string, unknown>;
  if (!parents.maman || !parents.papa) {
    return null;
  }

  const raw = candidate as unknown as CapKidPersistedData;
  const sanitizedInbox = raw.inbox.map((item) => ({
    ...item,
    filePreviewUrl: isSafeImageDataUrl(item.filePreviewUrl) ? item.filePreviewUrl : undefined,
  }));

  return {
    parents: raw.parents,
    kids: raw.kids,
    settings: raw.settings,
    bleUuids: raw.bleUuids,
    buzzerConfig: raw.buzzerConfig,
    vibConfigs: raw.vibConfigs,
    events: raw.events,
    routines: raw.routines,
    kidActivities: raw.kidActivities,
    devices: raw.devices,
    inbox: sanitizedInbox,
  };
}
