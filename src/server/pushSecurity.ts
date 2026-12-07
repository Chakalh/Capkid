import crypto from 'node:crypto';

export interface VerifiedFirebaseToken {
  valid: boolean;
  uid?: string;
  email?: string;
  emailVerified?: boolean;
  reason?: string;
}

export interface ValidatedRegisterBody {
  familyId: string;
  role: 'maman' | 'papa' | 'kid';
  platform: string;
  fcmToken?: string;
}

export interface ValidatedPushBody {
  familyId: string;
  title: string;
  body: string;
  privacyLevel: 'complet' | 'discret' | 'prive';
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const ALLOWED_ROLES = new Set(['maman', 'papa', 'kid']);
const ALLOWED_PRIVACY = new Set(['complet', 'discret', 'prive']);
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAtMs: number } | null = null;

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const jsonStr = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function verifyFirebaseIdTokenWithCerts(
  token: string,
  expectedProjectId: string,
  certs: Record<string, string>,
  nowSec = Math.floor(Date.now() / 1000),
): VerifiedFirebaseToken {
  if (!token || typeof token !== 'string' || token.length > 8192) {
    return { valid: false, reason: 'Jeton d’authentification absent ou invalide.' };
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'Format JWT invalide.' };
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson(headerB64);
  const payload = decodeBase64UrlJson(payloadB64);

  if (!header || !payload) {
    return { valid: false, reason: 'Contenu JWT illisible.' };
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return { valid: false, reason: 'Algorithme ou clé JWT non autorisée.' };
  }

  const certPem = certs[header.kid];
  if (!certPem) {
    return { valid: false, reason: 'Clé publique Firebase inconnue ou expirée.' };
  }

  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : 0;
  const aud = typeof payload.aud === 'string' ? payload.aud : '';
  const iss = typeof payload.iss === 'string' ? payload.iss : '';
  const sub = typeof payload.sub === 'string' ? payload.sub : '';

  if (exp <= nowSec) {
    return { valid: false, reason: 'Session expirée.' };
  }
  if (iat > nowSec + 300 || authTime > nowSec + 300) {
    return { valid: false, reason: 'Horodatage du jeton invalide.' };
  }
  if (!expectedProjectId || aud !== expectedProjectId) {
    return { valid: false, reason: 'Audience du jeton non reconnue.' };
  }
  if (iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    return { valid: false, reason: 'Émetteur du jeton invalide.' };
  }
  if (!SAFE_ID_RE.test(sub)) {
    return { valid: false, reason: 'Identifiant utilisateur (sub) invalide.' };
  }

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signatureBytes = Buffer.from(signatureB64, 'base64url');
    const ok = verifier.verify(certPem, signatureBytes);
    if (!ok) {
      return { valid: false, reason: 'Signature cryptographique du jeton invalide.' };
    }
  } catch {
    return { valid: false, reason: 'Erreur lors de la vérification cryptographique du jeton.' };
  }

  return {
    valid: true,
    uid: sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    emailVerified: payload.email_verified === true,
  };
}

export async function getGoogleSecureTokenCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAtMs > now) {
    return cachedCerts.certs;
  }

  const res = await fetch(GOOGLE_CERTS_URL, {
    method: 'GET',
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) {
    if (cachedCerts) return cachedCerts.certs;
    throw new Error(`Impossible de récupérer les certificats Firebase (${res.status})`);
  }

  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeSec = maxAgeMatch ? Math.min(86400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  cachedCerts = {
    certs,
    expiresAtMs: now + maxAgeSec * 1000,
  };
  return certs;
}

export async function verifyFirebaseBearerToken(
  authHeader: string | undefined,
  expectedProjectId: string,
): Promise<VerifiedFirebaseToken> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false, reason: 'En-tête Authorization Bearer manquant.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();
  let certs = await getGoogleSecureTokenCerts(false);
  let result = verifyFirebaseIdTokenWithCerts(token, expectedProjectId, certs);
  if (!result.valid && result.reason?.includes('inconnue')) {
    certs = await getGoogleSecureTokenCerts(true);
    result = verifyFirebaseIdTokenWithCerts(token, expectedProjectId, certs);
  }
  return result;
}

export function validatePushRegistrationBody(body: unknown): {
  ok: boolean;
  data?: ValidatedRegisterBody;
  error?: string;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Corps JSON invalide.' };
  }
  const raw = body as Record<string, unknown>;
  const familyId = typeof raw.familyId === 'string' ? raw.familyId.trim() : '';
  const rawRole = typeof raw.role === 'string' ? raw.role.trim().toLowerCase() : '';
  const role: 'maman' | 'papa' | 'kid' = ALLOWED_ROLES.has(rawRole)
    ? (rawRole as 'maman' | 'papa' | 'kid')
    : rawRole.startsWith('kid')
      ? 'kid'
      : 'maman';

  if (!SAFE_ID_RE.test(familyId) || familyId === 'famille-capkid-demo') {
    return { ok: false, error: 'Identifiant famille invalide ou réservé.' };
  }
  if (typeof raw.role !== 'string' || !raw.role.trim()) {
    return { ok: false, error: 'Rôle requis.' };
  }

  const platform =
    typeof raw.platform === 'string' && raw.platform.trim()
      ? raw.platform.trim().slice(0, 40)
      : 'web-sw';

  let fcmToken: string | undefined;
  if (raw.fcmToken !== undefined) {
    if (typeof raw.fcmToken !== 'string' || raw.fcmToken.length > 512) {
      return { ok: false, error: 'Jeton FCM invalide.' };
    }
    fcmToken = raw.fcmToken.trim() || undefined;
  }

  return {
    ok: true,
    data: { familyId, role, platform, fcmToken },
  };
}

export function validatePushNotificationBody(body: unknown): {
  ok: boolean;
  data?: ValidatedPushBody;
  error?: string;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Corps JSON invalide.' };
  }
  const raw = body as Record<string, unknown>;
  const familyId = typeof raw.familyId === 'string' ? raw.familyId.trim() : '';
  const titleRaw = typeof raw.title === 'string' ? raw.title.trim() : '';
  const bodyRaw = typeof raw.body === 'string' ? raw.body.trim() : '';
  const privacyRaw = typeof raw.privacyLevel === 'string' ? raw.privacyLevel.trim() : 'complet';

  if (!SAFE_ID_RE.test(familyId) || familyId === 'famille-capkid-demo') {
    return { ok: false, error: 'Identifiant famille invalide ou réservé.' };
  }
  if (!titleRaw || titleRaw.length > 120) {
    return { ok: false, error: 'Titre de notification requis (max 120 caractères).' };
  }
  if (bodyRaw.length > 500) {
    return { ok: false, error: 'Message trop long (max 500 caractères).' };
  }

  const privacyLevel: 'complet' | 'discret' | 'prive' = ALLOWED_PRIVACY.has(privacyRaw)
    ? (privacyRaw as 'complet' | 'discret' | 'prive')
    : 'complet';

  const sanitizedTitle = privacyLevel === 'prive' ? 'Rappel CapKid' : titleRaw;
  const sanitizedBody = privacyLevel === 'complet' ? bodyRaw : '';

  return {
    ok: true,
    data: {
      familyId,
      title: sanitizedTitle,
      body: sanitizedBody,
      privacyLevel,
    },
  };
}

export type ValidatedWatchPlatform =
  | 'watchOS'
  | 'Wear OS'
  | 'Garmin'
  | 'Fitbit / Pixel Watch'
  | 'Montre Enfant 4G/GPS'
  | 'Wi-Fi CapKid';

export interface ValidatedWatchPairCreateBody {
  familyId: string;
  suggestedPlatform?: ValidatedWatchPlatform;
  label?: string;
}

export interface ValidatedWatchPairClaimBody {
  code: string;
  watchName: string;
  platform: ValidatedWatchPlatform;
  batteryPct: number;
}

export interface ValidatedWatchHeartbeatBody {
  code: string;
  watchSecret: string;
  batteryPct?: number;
}

export const WATCH_PAIR_CODE_RE = /^[A-Z0-9]{6}$/;
const ALLOWED_WATCH_PLATFORMS = new Set<ValidatedWatchPlatform>([
  'watchOS',
  'Wear OS',
  'Garmin',
  'Fitbit / Pixel Watch',
  'Montre Enfant 4G/GPS',
  'Wi-Fi CapKid',
]);

export function validateWatchPairingCreateBody(body: unknown): {
  ok: boolean;
  data?: ValidatedWatchPairCreateBody;
  error?: string;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Corps JSON invalide.' };
  }
  const raw = body as Record<string, unknown>;
  const familyId = typeof raw.familyId === 'string' ? raw.familyId.trim() : '';
  if (!SAFE_ID_RE.test(familyId) || familyId === 'famille-capkid-demo') {
    return { ok: false, error: 'Identifiant famille invalide ou réservé.' };
  }

  let suggestedPlatform: ValidatedWatchPlatform | undefined;
  if (typeof raw.suggestedPlatform === 'string' && raw.suggestedPlatform.trim()) {
    const p = raw.suggestedPlatform.trim() as ValidatedWatchPlatform;
    if (!ALLOWED_WATCH_PLATFORMS.has(p)) {
      return { ok: false, error: 'Plateforme montre non reconnue.' };
    }
    suggestedPlatform = p;
  }

  const label =
    typeof raw.label === 'string' && raw.label.trim()
      ? raw.label.trim().slice(0, 60)
      : undefined;

  return { ok: true, data: { familyId, suggestedPlatform, label } };
}

export function validateWatchPairingClaimBody(body: unknown): {
  ok: boolean;
  data?: ValidatedWatchPairClaimBody;
  error?: string;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Corps JSON invalide.' };
  }
  const raw = body as Record<string, unknown>;
  const code = typeof raw.code === 'string' ? raw.code.trim().toUpperCase() : '';
  const watchName = typeof raw.watchName === 'string' ? raw.watchName.trim().slice(0, 60) : '';
  const platformRaw = typeof raw.platform === 'string' ? raw.platform.trim() : 'Wear OS';
  const batteryRaw = typeof raw.batteryPct === 'number' ? raw.batteryPct : 100;

  if (!WATCH_PAIR_CODE_RE.test(code)) {
    return { ok: false, error: 'Code d’association invalide (6 caractères attendus).' };
  }
  if (!watchName) {
    return { ok: false, error: 'Nom de la montre requis.' };
  }
  const platform: ValidatedWatchPlatform = ALLOWED_WATCH_PLATFORMS.has(
    platformRaw as ValidatedWatchPlatform,
  )
    ? (platformRaw as ValidatedWatchPlatform)
    : 'Wear OS';

  const batteryPct = Math.max(0, Math.min(100, Math.round(Number.isFinite(batteryRaw) ? batteryRaw : 100)));

  return {
    ok: true,
    data: { code, watchName, platform, batteryPct },
  };
}

export function validateWatchHeartbeatBody(body: unknown): {
  ok: boolean;
  data?: ValidatedWatchHeartbeatBody;
  error?: string;
} {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, error: 'Corps JSON invalide.' };
  }
  const raw = body as Record<string, unknown>;
  const code = typeof raw.code === 'string' ? raw.code.trim().toUpperCase() : '';
  const watchSecret = typeof raw.watchSecret === 'string' ? raw.watchSecret.trim() : '';

  if (!WATCH_PAIR_CODE_RE.test(code)) {
    return { ok: false, error: 'Code montre invalide.' };
  }
  if (!/^[a-fA-F0-9]{24,128}$/.test(watchSecret)) {
    return { ok: false, error: 'Jeton compagnon montre invalide.' };
  }

  let batteryPct: number | undefined;
  if (typeof raw.batteryPct === 'number' && Number.isFinite(raw.batteryPct)) {
    batteryPct = Math.max(0, Math.min(100, Math.round(raw.batteryPct)));
  }

  return { ok: true, data: { code, watchSecret, batteryPct } };
}
