import crypto from 'node:crypto';

export interface AppAccessTokenClaims {
  typ: 'capkid_access';
  sid: string;
  uid: string;
  familyId: string;
  role: 'maman' | 'papa' | 'kid';
  emailVerified: boolean;
  iat: number;
  exp: number;
}

export interface RefreshSessionRecord {
  sessionId: string;
  uid: string;
  familyId: string;
  role: 'maman' | 'papa' | 'kid';
  deviceLabel: string;
  refreshTokenHash: string;
  previousTokenHashes: string[];
  createdAt: string;
  lastUsedAt: string;
  expiresAtMs: number;
  revokedAt?: string;
}

export interface PinLockState {
  pinHash: string;
  pinSalt: string;
  consecutiveFailures: number;
  totalFailures: number;
  tempLockedUntilMs: number;
  requiresFullReauth: boolean;
  updatedAt: string;
}

const ACCESS_TOKEN_TTL_SEC = 15 * 60; // 15 minutes
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const TEMP_LOCK_THRESHOLD = 5;
const TEMP_LOCK_DURATION_MS = 5 * 60 * 1000; // 5 minutes temporary lock
const HARD_LOCK_TOTAL_FAILURES = 10; // Full Google/Apple re-auth required after 10 total failures
const MAX_SESSIONS_PER_USER = 10;

const WEAK_PIN_SET = new Set([
  '0000',
  '1111',
  '2222',
  '3333',
  '4444',
  '5555',
  '6666',
  '7777',
  '8888',
  '9999',
  '0123',
  '1234',
  '2345',
  '3456',
  '4567',
  '5678',
  '6789',
  '9876',
  '8765',
  '7654',
  '6543',
  '5432',
  '4321',
  '3210',
  '1212',
  '1313',
  '2020',
  '2024',
  '2025',
  '2026',
  '1122',
  '2580',
  '0852',
]);

let runtimeSigningSecret: string | null = null;
function getSigningSecret(): string {
  const envSecret = process.env.SESSION_SIGNING_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (!runtimeSigningSecret) {
    runtimeSigningSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimeSigningSecret;
}

const refreshSessions = new Map<string, RefreshSessionRecord>();
const pinRecords = new Map<string, PinLockState>();

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function isWeakPinServer(pin: string): boolean {
  if (!/^\d{4}$/.test(pin)) return true;
  if (/^(\d)\1{3}$/.test(pin)) return true;
  if (WEAK_PIN_SET.has(pin)) return true;

  const digits = pin.split('').map(Number);
  const isAscending = digits.every((d, i) => i === 0 || d === digits[i - 1] + 1);
  const isDescending = digits.every((d, i) => i === 0 || d === digits[i - 1] - 1);
  return isAscending || isDescending;
}

function hashPinScrypt(pin: string, saltHex: string): string {
  return crypto.scryptSync(pin, saltHex, 32).toString('hex');
}

export function hasServerBackupPin(
  familyId: string,
  role: 'maman' | 'papa' | 'kid',
): boolean {
  return pinRecords.has(`${familyId}:${role}`);
}

export function setServerBackupPin(
  familyId: string,
  role: 'maman' | 'papa' | 'kid',
  pin: string,
): { ok: boolean; error?: string } {
  const cleanPin = pin.trim();
  if (!/^\d{4}$/.test(cleanPin)) {
    return { ok: false, error: 'Le code PIN doit contenir exactement 4 chiffres.' };
  }
  if (isWeakPinServer(cleanPin)) {
    return {
      ok: false,
      error: 'Code PIN trop faible (évitez 0000, 1234, suites ou répétitions).',
    };
  }
  const key = `${familyId}:${role}`;
  const saltHex = crypto.randomBytes(16).toString('hex');
  pinRecords.set(key, {
    pinHash: hashPinScrypt(cleanPin, saltHex),
    pinSalt: saltHex,
    consecutiveFailures: 0,
    totalFailures: 0,
    tempLockedUntilMs: 0,
    requiresFullReauth: false,
    updatedAt: new Date().toISOString(),
  });
  return { ok: true };
}

export function resetPinHardLockAfterOAuth(familyId: string, role?: 'maman' | 'papa'): void {
  const roles: Array<'maman' | 'papa'> = role ? [role] : ['maman', 'papa'];
  for (const r of roles) {
    const rec = pinRecords.get(`${familyId}:${r}`);
    if (rec) {
      rec.consecutiveFailures = 0;
      rec.totalFailures = 0;
      rec.tempLockedUntilMs = 0;
      rec.requiresFullReauth = false;
    }
  }
}

export function verifyServerBackupPin(
  familyId: string,
  role: 'maman' | 'papa' | 'kid',
  enteredPin: string,
  nowMs = Date.now(),
): {
  ok: boolean;
  status: number;
  tempLocked?: boolean;
  requiresFullReauth?: boolean;
  retryAfterSec?: number;
  attemptsRemaining?: number;
  error?: string;
} {
  const key = `${familyId}:${role}`;
  const rec = pinRecords.get(key);
  if (!rec) {
    return {
      ok: false,
      status: 404,
      error: 'Aucun code PIN de secours enregistré côté serveur pour ce profil.',
    };
  }

  if (rec.requiresFullReauth) {
    return {
      ok: false,
      status: 423,
      requiresFullReauth: true,
      attemptsRemaining: 0,
      error: 'Trop d’échecs : reconnexion complète Google ou Apple requise.',
    };
  }

  if (rec.tempLockedUntilMs > nowMs) {
    const retryAfterSec = Math.max(1, Math.ceil((rec.tempLockedUntilMs - nowMs) / 1000));
    return {
      ok: false,
      status: 423,
      tempLocked: true,
      retryAfterSec,
      attemptsRemaining: 0,
      error: `Verrouillage temporaire actif (${retryAfterSec}s restantes).`,
    };
  }

  // Cooldown expired cleanly -> reset consecutive window counter while preserving totalFailures
  if (rec.tempLockedUntilMs > 0 && rec.tempLockedUntilMs <= nowMs) {
    rec.tempLockedUntilMs = 0;
    rec.consecutiveFailures = 0;
  }

  const cleanPin = enteredPin.trim();
  const candidateHash = /^\d{4}$/.test(cleanPin) ? hashPinScrypt(cleanPin, rec.pinSalt) : '';
  if (candidateHash && timingSafeEqualStr(candidateHash, rec.pinHash)) {
    rec.consecutiveFailures = 0;
    rec.totalFailures = 0;
    rec.tempLockedUntilMs = 0;
    return { ok: true, status: 200, attemptsRemaining: TEMP_LOCK_THRESHOLD };
  }

  rec.consecutiveFailures += 1;
  rec.totalFailures += 1;

  if (rec.totalFailures >= HARD_LOCK_TOTAL_FAILURES) {
    rec.requiresFullReauth = true;
    return {
      ok: false,
      status: 423,
      requiresFullReauth: true,
      attemptsRemaining: 0,
      error: 'Trop de tentatives erronées : reconnexion complète Google ou Apple obligatoire.',
    };
  }

  if (rec.consecutiveFailures >= TEMP_LOCK_THRESHOLD) {
    rec.tempLockedUntilMs = nowMs + TEMP_LOCK_DURATION_MS;
    const retryAfterSec = Math.ceil(TEMP_LOCK_DURATION_MS / 1000);
    return {
      ok: false,
      status: 423,
      tempLocked: true,
      retryAfterSec,
      attemptsRemaining: 0,
      error: '5 essais incorrects : profil verrouillé temporairement pour 5 minutes.',
    };
  }

  const remaining = Math.max(0, TEMP_LOCK_THRESHOLD - rec.consecutiveFailures);
  return {
    ok: false,
    status: 401,
    attemptsRemaining: remaining,
    error: `Code PIN incorrect (${remaining} essai${remaining > 1 ? 's' : ''} restant${remaining > 1 ? 's' : ''}).`,
  };
}

export function issueAccessToken(
  claims: Omit<AppAccessTokenClaims, 'typ' | 'iat' | 'exp'>,
  nowSec = Math.floor(Date.now() / 1000),
): { accessToken: string; expiresInSec: number; expiresAt: string } {
  const fullClaims: AppAccessTokenClaims = {
    typ: 'capkid_access',
    ...claims,
    iat: nowSec,
    exp: nowSec + ACCESS_TOKEN_TTL_SEC,
  };
  const headerB64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(fullClaims)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  return {
    accessToken: `${headerB64}.${payloadB64}.${sig}`,
    expiresInSec: ACCESS_TOKEN_TTL_SEC,
    expiresAt: new Date(fullClaims.exp * 1000).toISOString(),
  };
}

export function verifyAccessToken(
  token: string,
  nowSec = Math.floor(Date.now() / 1000),
): { valid: boolean; claims?: AppAccessTokenClaims; reason?: string } {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { valid: false, reason: 'Format de jeton d’accès invalide.' };
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${headerB64}.${payloadB64}`)
    .digest('base64url');

  if (!timingSafeEqualStr(sigB64, expectedSig)) {
    return { valid: false, reason: 'Signature de session invalide.' };
  }

  try {
    const header = JSON.parse(
      Buffer.from(headerB64, 'base64url').toString('utf8'),
    ) as { alg?: string; typ?: string };
    if (header.alg !== 'HS256' || header.typ !== 'JWT') {
      return { valid: false, reason: 'En-tête de jeton invalide.' };
    }
    const claims = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as AppAccessTokenClaims;
    const validRole = claims.role === 'maman' || claims.role === 'papa' || claims.role === 'kid';
    if (
      claims.typ !== 'capkid_access' ||
      !claims.sid ||
      !claims.uid ||
      !claims.familyId ||
      !validRole ||
      claims.emailVerified !== true
    ) {
      return { valid: false, reason: 'Contenu de session invalide.' };
    }
    if (claims.exp <= nowSec) {
      return { valid: false, reason: 'Jeton d’accès expiré (rafraîchissement requis).' };
    }
    const session = refreshSessions.get(claims.sid);
    if (
      !session ||
      session.revokedAt ||
      session.expiresAtMs <= nowSec * 1000 ||
      session.uid !== claims.uid ||
      session.familyId !== claims.familyId ||
      session.role !== claims.role
    ) {
      return { valid: false, reason: 'Session révoquée ou expirée.' };
    }
    return { valid: true, claims };
  } catch {
    return { valid: false, reason: 'Jeton d’accès illisible.' };
  }
}

export function createAppSession(params: {
  uid: string;
  familyId: string;
  role: 'maman' | 'papa' | 'kid';
  emailVerified: boolean;
  deviceLabel: string;
}): {
  sessionId: string;
  accessToken: string;
  refreshToken: string;
  expiresInSec: number;
  expiresAt: string;
} {
  // Prune expired or revoked sessions if map grows large
  const nowMs = Date.now();
  if (refreshSessions.size > 4000) {
    for (const [sid, s] of refreshSessions.entries()) {
      if (s.revokedAt || s.expiresAtMs <= nowMs) {
        refreshSessions.delete(sid);
      }
    }
  }
  const userSessions = Array.from(refreshSessions.values())
    .filter((s) => s.uid === params.uid && !s.revokedAt && s.expiresAtMs > nowMs)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  while (userSessions.length >= MAX_SESSIONS_PER_USER) {
    const oldest = userSessions.shift();
    if (oldest) {
      oldest.revokedAt = new Date(nowMs).toISOString();
    }
  }

  const sessionId = `sess_${crypto.randomUUID()}`;
  const rawRefreshToken = crypto.randomBytes(48).toString('hex');
  const nowIso = new Date(nowMs).toISOString();

  refreshSessions.set(sessionId, {
    sessionId,
    uid: params.uid,
    familyId: params.familyId,
    role: params.role,
    deviceLabel: params.deviceLabel.trim().slice(0, 60) || 'Appareil CapKid',
    refreshTokenHash: sha256Hex(rawRefreshToken),
    previousTokenHashes: [],
    createdAt: nowIso,
    lastUsedAt: nowIso,
    expiresAtMs: nowMs + REFRESH_TOKEN_TTL_MS,
  });

  const access = issueAccessToken({
    sid: sessionId,
    uid: params.uid,
    familyId: params.familyId,
    role: params.role,
    emailVerified: params.emailVerified,
  });

  return {
    sessionId,
    accessToken: access.accessToken,
    refreshToken: rawRefreshToken,
    expiresInSec: access.expiresInSec,
    expiresAt: access.expiresAt,
  };
}

export function rotateRefreshSession(
  sessionId: string,
  rawRefreshToken: string,
  nowMs = Date.now(),
): {
  ok: boolean;
  reuseDetected?: boolean;
  uid?: string;
  familyId?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresInSec?: number;
  expiresAt?: string;
  error?: string;
} {
  const session = refreshSessions.get(sessionId);
  if (!session) {
    return { ok: false, error: 'Session introuvable.' };
  }
  if (session.revokedAt || session.expiresAtMs <= nowMs) {
    return {
      ok: false,
      uid: session.uid,
      familyId: session.familyId,
      error: 'Session révoquée ou expirée.',
    };
  }

  const candidateHash = sha256Hex(rawRefreshToken.trim());
  if (session.previousTokenHashes.some((prev) => timingSafeEqualStr(prev, candidateHash))) {
    // Refresh token reuse attack detected -> revoke session immediately
    session.revokedAt = new Date(nowMs).toISOString();
    return {
      ok: false,
      reuseDetected: true,
      uid: session.uid,
      familyId: session.familyId,
      error: 'Réutilisation de jeton détectée : session révoquée par sécurité.',
    };
  }

  if (!timingSafeEqualStr(candidateHash, session.refreshTokenHash)) {
    return { ok: false, error: 'Jeton de rafraîchissement invalide.' };
  }

  const nextRefreshToken = crypto.randomBytes(48).toString('hex');
  session.previousTokenHashes = [...session.previousTokenHashes, session.refreshTokenHash].slice(-5);
  session.refreshTokenHash = sha256Hex(nextRefreshToken);
  session.lastUsedAt = new Date(nowMs).toISOString();

  const access = issueAccessToken(
    {
      sid: session.sessionId,
      uid: session.uid,
      familyId: session.familyId,
      role: session.role,
      emailVerified: true,
    },
    Math.floor(nowMs / 1000),
  );

  return {
    ok: true,
    uid: session.uid,
    familyId: session.familyId,
    accessToken: access.accessToken,
    refreshToken: nextRefreshToken,
    expiresInSec: access.expiresInSec,
    expiresAt: access.expiresAt,
  };
}

export function listUserSessions(uid: string, familyId: string) {
  const nowMs = Date.now();
  return Array.from(refreshSessions.values())
    .filter((s) => s.uid === uid && s.familyId === familyId && !s.revokedAt && s.expiresAtMs > nowMs)
    .map((s) => ({
      sessionId: s.sessionId,
      role: s.role,
      deviceLabel: s.deviceLabel,
      createdAt: s.createdAt,
      lastUsedAt: s.lastUsedAt,
      expiresAt: new Date(s.expiresAtMs).toISOString(),
    }));
}

export function revokeSessions(params: {
  uid: string;
  familyId: string;
  sessionId?: string;
  all?: boolean;
}): number {
  const nowIso = new Date().toISOString();
  let revoked = 0;
  for (const s of refreshSessions.values()) {
    if (s.uid !== params.uid || s.familyId !== params.familyId || s.revokedAt) continue;
    if (params.all || (params.sessionId && s.sessionId === params.sessionId)) {
      s.revokedAt = nowIso;
      revoked += 1;
    }
  }
  return revoked;
}

const RESERVED_FAMILY_IDS = new Set([
  'famille-capkid-demo',
  'admin',
  'administrator',
  'test',
  'demo',
  'default',
  'public',
  'root',
  'system',
  'null',
  'undefined',
]);

export function isFamilyScopeMatched(
  callerFamilyId: string | undefined,
  requestedFamilyId: string,
): boolean {
  const clean = requestedFamilyId.trim();
  if (!clean || RESERVED_FAMILY_IDS.has(clean.toLowerCase())) {
    return false;
  }
  if (callerFamilyId && callerFamilyId !== clean) {
    return false;
  }
  return true;
}

export function isStrictPersonalFamilyId(familyId: string, uid: string): boolean {
  const cleanFamily = familyId.trim();
  const match = /^famille-([a-zA-Z0-9_-]{12})$/.exec(cleanFamily);
  if (!match) return false;
  const expectedPrefix = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);
  return expectedPrefix.length >= 4 && match[1] === expectedPrefix;
}

export function canBootstrapPersonalFamilyId(familyId: string, uid: string): boolean {
  const cleanFamily = familyId.trim();
  if (!cleanFamily || cleanFamily.length < 8 || RESERVED_FAMILY_IDS.has(cleanFamily.toLowerCase())) {
    return false;
  }
  const match = /^famille-([a-zA-Z0-9_-]{12})$/.exec(cleanFamily);
  if (!match) {
    return true;
  }
  const expectedPrefix = uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 12);
  return expectedPrefix.length >= 4 && match[1] === expectedPrefix;
}

export function eraseFamilySecurityState(familyId: string): void {
  for (const [sid, session] of refreshSessions.entries()) {
    if (session.familyId === familyId) {
      refreshSessions.delete(sid);
    }
  }
  for (const key of Array.from(pinRecords.keys())) {
    if (key.startsWith(`${familyId}:`)) {
      pinRecords.delete(key);
    }
  }
}
