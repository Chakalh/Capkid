import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'node:crypto';
import { auditLogger } from './src/server/auditLogger.ts';
import {
  authorizeDocumentAccess,
  createSignedDocumentDownloadToken,
  deletePrivateDocument,
  eraseFamilyDocuments,
  listFamilyDocuments,
  readPrivateDocumentBuffer,
  updatePrivateDocumentMetadata,
  validateAndStorePrivateDocument,
  verifySignedDocumentDownloadToken,
} from './src/server/documentVault.ts';
import {
  validatePushNotificationBody,
  validatePushRegistrationBody,
  validateWatchHeartbeatBody,
  validateWatchPairingClaimBody,
  validateWatchPairingCreateBody,
  verifyFirebaseBearerToken,
  WATCH_PAIR_CODE_RE,
  type ValidatedWatchPlatform,
} from './src/server/pushSecurity.ts';
import {
  canBootstrapPersonalFamilyId,
  createAppSession,
  eraseFamilySecurityState,
  isFamilyScopeMatched,
  isStrictPersonalFamilyId,
  listUserSessions,
  resetPinHardLockAfterOAuth,
  revokeSessions,
  rotateRefreshSession,
  setServerBackupPin,
  verifyAccessToken,
  verifyServerBackupPin,
} from './src/server/sessionSecurity.ts';

interface DeviceRegistration {
  familyId: string;
  ownerUid: string;
  role: string;
  platform: string;
  fcmToken?: string;
  registeredAt: string;
}

interface WatchAlertItem {
  id: string;
  title: string;
  body: string;
  sentAt: string;
}

interface WatchPairingSession {
  code: string;
  familyId: string;
  ownerUid: string;
  suggestedPlatform?: ValidatedWatchPlatform;
  label?: string;
  status: 'waiting' | 'paired';
  createdAtMs: number;
  expiresAtMs: number;
  watchSecret?: string;
  watchName?: string;
  platform?: ValidatedWatchPlatform;
  batteryPct?: number;
  lastSeenAt?: string;
  pendingAlerts: WatchAlertItem[];
}

const MAX_FAMILIES = 500;
const MAX_FAMILIES_PER_UID = 3;
const MAX_DEVICES_PER_FAMILY = 8;
const MAX_WATCH_SESSIONS = 300;
const MAX_WATCH_SESSIONS_PER_FAMILY = 8;
const MAX_WATCH_SESSIONS_PER_UID = 8;
const WATCH_PAIR_TTL_MS = 10 * 60 * 1000;
const PAIR_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

const deviceRegistry = new Map<string, DeviceRegistration[]>();
const familyAuthorizedUids = new Map<string, Set<string>>();
const familyOwnerUid = new Map<string, string>();
const watchPairingSessions = new Map<string, WatchPairingSession>();
const rateLimitBuckets = new Map<string, { count: number; resetAtMs: number }>();

function generateWatchPairCode(): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) {
      code += PAIR_CODE_ALPHABET[crypto.randomInt(PAIR_CODE_ALPHABET.length)];
    }
    if (!watchPairingSessions.has(code)) {
      return code;
    }
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function pruneExpiredWatchSessions(nowMs = Date.now()): void {
  for (const [code, session] of watchPairingSessions.entries()) {
    const idleExpired =
      session.status === 'waiting'
        ? nowMs > session.expiresAtMs
        : nowMs - (session.lastSeenAt ? Date.parse(session.lastSeenAt) : session.createdAtMs) >
          24 * 60 * 60 * 1000;
    if (idleExpired) {
      watchPairingSessions.delete(code);
    }
  }
}

function checkRateLimit(bucket: string, ip: string, maxPerMinute: number, nowMs = Date.now()): boolean {
  const key = `${bucket}:${ip || 'unknown'}`;
  const entry = rateLimitBuckets.get(key);
  if (!entry || nowMs > entry.resetAtMs) {
    if (rateLimitBuckets.size > 4000) {
      for (const [k, v] of rateLimitBuckets.entries()) {
        if (nowMs > v.resetAtMs) {
          rateLimitBuckets.delete(k);
        }
      }
      if (rateLimitBuckets.size > 4000) {
        let evicted = 0;
        for (const k of rateLimitBuckets.keys()) {
          rateLimitBuckets.delete(k);
          evicted += 1;
          if (evicted >= 500) break;
        }
      }
    }
    rateLimitBuckets.set(key, { count: 1, resetAtMs: nowMs + 60_000 });
    return true;
  }
  if (entry.count >= maxPerMinute) {
    return false;
  }
  entry.count += 1;
  return true;
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function loadFirebaseProjectId(): string {
  if (process.env.FIREBASE_PROJECT_ID) {
    return process.env.FIREBASE_PROJECT_ID.trim();
  }
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
    return raw.projectId || '';
  } catch {
    return '';
  }
}

function countOwnedFamilies(uid: string): number {
  let count = 0;
  for (const owner of familyOwnerUid.values()) {
    if (owner === uid) count += 1;
  }
  return count;
}

function bootstrapFamilyWorkspace(familyId: string, uid: string): boolean {
  const existingOwners = familyAuthorizedUids.get(familyId);
  if (!existingOwners) {
    if (!canBootstrapPersonalFamilyId(familyId, uid)) {
      return false;
    }
    if (familyAuthorizedUids.size >= MAX_FAMILIES || countOwnedFamilies(uid) >= MAX_FAMILIES_PER_UID) {
      return false;
    }
    familyAuthorizedUids.set(familyId, new Set([uid]));
    familyOwnerUid.set(familyId, uid);
    return true;
  }
  return existingOwners.has(uid);
}

function isAuthorizedForFamily(familyId: string, uid: string): boolean {
  const existingOwners = familyAuthorizedUids.get(familyId);
  if (!existingOwners) {
    if (!isStrictPersonalFamilyId(familyId, uid)) {
      return false;
    }
    if (familyAuthorizedUids.size >= MAX_FAMILIES || countOwnedFamilies(uid) >= MAX_FAMILIES_PER_UID) {
      return false;
    }
    familyAuthorizedUids.set(familyId, new Set([uid]));
    familyOwnerUid.set(familyId, uid);
    return true;
  }
  return existingOwners.has(uid);
}

function hasFamilyAccess(familyId: string, uid: string): boolean {
  const existingOwners = familyAuthorizedUids.get(familyId);
  if (existingOwners) {
    return existingOwners.has(uid);
  }
  return isStrictPersonalFamilyId(familyId, uid);
}

async function resolveCallerAuth(
  req: Request,
  firebaseProjectId: string,
): Promise<{
  valid: boolean;
  uid?: string;
  emailVerified?: boolean;
  role?: 'maman' | 'papa' | 'kid';
  familyId?: string;
  sessionId?: string;
  reason?: string;
}> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { valid: false, reason: 'En-tête Authorization Bearer manquant.' };
  }
  const token = authHeader.slice('Bearer '.length).trim();

  // First try CapKid short-lived access token
  const accessCheck = verifyAccessToken(token);
  if (accessCheck.valid && accessCheck.claims) {
    return {
      valid: true,
      uid: accessCheck.claims.uid,
      emailVerified: accessCheck.claims.emailVerified,
      role: accessCheck.claims.role,
      familyId: accessCheck.claims.familyId,
      sessionId: accessCheck.claims.sid,
    };
  }

  // Fallback to direct cryptographic Firebase ID token verification (Google / Apple federated JWT)
  const fbRes = await verifyFirebaseBearerToken(authHeader, firebaseProjectId);
  if (fbRes.valid && fbRes.uid) {
    return {
      valid: true,
      uid: fbRes.uid,
      emailVerified: fbRes.emailVerified,
    };
  }
  return { valid: false, reason: fbRes.reason || accessCheck.reason || 'Session invalide.' };
}

function sendRateLimited(res: Response): void {
  res.status(429).json({ error: 'Trop de requêtes. Réessayez dans une minute.' });
}

async function startServer() {
  const app = express();
  const firebaseProjectId = loadFirebaseProjectId();
  const isProduction = process.env.NODE_ENV === 'production';

  app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal']);
  app.disable('x-powered-by');

  // Block internal AI Studio reference assets from being served over HTTP
  app.use((req, res, next) => {
    if (req.path === '/assets/aistudio' || req.path.startsWith('/assets/aistudio/')) {
      res.status(404).end();
      return;
    }
    next();
  });

  // HTTPS / TLS enforcement + Strict Security Headers
  app.use((req, res, next) => {
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
    if (isProduction && forwardedProto === 'http') {
      if (req.path.startsWith('/api/')) {
        res.status(426).json({ error: 'HTTPS/TLS requis pour accéder à l’API.' });
        return;
      }
      const host = req.headers.host;
      if (host) {
        res.redirect(301, `https://${host}${req.originalUrl}`);
        return;
      }
    }

    if (req.secure || forwardedProto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
    if (req.path.startsWith('/api/')) {
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  // Upload route uses larger JSON body for validated up-to-5MB binary payloads (base64 encoded)
  const uploadJsonParser = express.json({ limit: '8mb' });
  app.use((req, res, next) => {
    if (req.path === '/api/documents/upload') {
      uploadJsonParser(req, res, next);
      return;
    }
    express.json({ limit: '64kb' })(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'capkid-security-relay' });
  });

  // =========================================================================
  // 1. Google / Apple OAuth -> Short-lived Access Token + Revocable Refresh Token
  // =========================================================================
  app.post('/api/auth/session', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('auth-session', ip, 20)) {
      sendRateLimited(res);
      return;
    }

    const fbAuth = await verifyFirebaseBearerToken(req.headers.authorization, firebaseProjectId);
    if (!fbAuth.valid || !fbAuth.uid) {
      res.status(401).json({ error: fbAuth.reason || 'ID token Google/Apple invalide.' });
      return;
    }
    if (!fbAuth.emailVerified) {
      res.status(403).json({ error: 'Adresse e-mail vérifiée requise.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const familyId = typeof body.familyId === 'string' ? body.familyId.trim() : '';
    const roleRaw = typeof body.role === 'string' ? body.role.trim().toLowerCase() : 'maman';
    const role: 'maman' | 'papa' | 'kid' =
      roleRaw === 'papa' ? 'papa' : roleRaw === 'kid' ? 'kid' : 'maman';
    const deviceLabel =
      typeof body.deviceLabel === 'string' && body.deviceLabel.trim()
        ? body.deviceLabel.trim().slice(0, 60)
        : 'Navigateur / Appareil CapKid';

    if (!SAFE_ID_RE.test(familyId) || familyId === 'famille-capkid-demo') {
      res.status(400).json({ error: 'Identifiant famille personnel invalide.' });
      return;
    }
    if (!bootstrapFamilyWorkspace(familyId, fbAuth.uid)) {
      res.status(403).json({ error: 'Accès refusé pour cet identifiant famille.' });
      return;
    }

    // Fresh cryptographic Google/Apple authentication unlocks any prior PIN hard-lock
    if (role === 'maman' || role === 'papa') {
      resetPinHardLockAfterOAuth(familyId, role);
    }

    const session = createAppSession({
      uid: fbAuth.uid,
      familyId,
      role,
      emailVerified: Boolean(fbAuth.emailVerified),
      deviceLabel,
    });

    auditLogger.record({
      eventType: 'AUTH_SESSION_CREATED',
      outcome: 'ALLOW',
      actorUid: fbAuth.uid,
      ip,
      familyId,
      resourceId: session.sessionId,
      meta: { role, deviceLabel },
    });

    res.json(session);
  });

  app.post('/api/auth/refresh', (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('auth-refresh', ip, 30)) {
      sendRateLimited(res);
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    const refreshToken = typeof body.refreshToken === 'string' ? body.refreshToken.trim() : '';

    if (!sessionId || !refreshToken) {
      res.status(400).json({ error: 'sessionId et refreshToken requis.' });
      return;
    }

    const rotated = rotateRefreshSession(sessionId, refreshToken);
    if (!rotated.ok) {
      if (rotated.reuseDetected && rotated.familyId) {
        auditLogger.record({
          eventType: 'AUTH_TOKEN_REUSE_BLOCKED',
          outcome: 'DENY',
          actorUid: rotated.uid,
          ip,
          familyId: rotated.familyId,
          resourceId: sessionId,
        });
      }
      res.status(401).json({ error: rotated.error || 'Rafraîchissement refusé.' });
      return;
    }

    if (rotated.familyId) {
      auditLogger.record({
        eventType: 'AUTH_SESSION_REFRESHED',
        outcome: 'ALLOW',
        actorUid: rotated.uid,
        ip,
        familyId: rotated.familyId,
        resourceId: sessionId,
      });
    }

    res.json({
      sessionId,
      accessToken: rotated.accessToken,
      refreshToken: rotated.refreshToken,
      expiresInSec: rotated.expiresInSec,
      expiresAt: rotated.expiresAt,
    });
  });

  app.get('/api/auth/sessions', async (req, res) => {
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    if (!caller.emailVerified || caller.role === 'kid') {
      res.status(403).json({ error: 'Gestion des sessions réservée aux parents vérifiés.' });
      return;
    }
    const familyId =
      typeof req.query.familyId === 'string' && req.query.familyId.trim()
        ? req.query.familyId.trim()
        : caller.familyId || '';
    if (
      !SAFE_ID_RE.test(familyId) ||
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !hasFamilyAccess(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }
    res.json({ sessions: listUserSessions(caller.uid, familyId) });
  });

  app.post('/api/auth/revoke', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('auth-revoke', ip, 20)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    if (!caller.emailVerified) {
      res.status(403).json({ error: 'Adresse e-mail vérifiée requise.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const familyId =
      typeof body.familyId === 'string' && body.familyId.trim()
        ? body.familyId.trim()
        : caller.familyId || '';
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : undefined;
    const all = body.all === true;

    if (
      !SAFE_ID_RE.test(familyId) ||
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !hasFamilyAccess(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }
    if (caller.role === 'kid' && (all || !sessionId || sessionId !== caller.sessionId)) {
      res.status(403).json({ error: 'Un profil enfant ne peut révoquer que sa propre session.' });
      return;
    }

    const revokedCount = revokeSessions({ uid: caller.uid, familyId, sessionId, all });
    auditLogger.record({
      eventType: 'AUTH_SESSION_REVOKED',
      outcome: 'ALLOW',
      actorUid: caller.uid,
      ip,
      familyId,
      resourceId: sessionId || (all ? 'ALL' : undefined),
      meta: { revokedCount },
    });

    res.json({ revokedCount });
  });

  // =========================================================================
  // 2. Server-Authoritative Backup PIN (Weak PIN Block + 2-Tier Lockout)
  // =========================================================================
  app.post('/api/auth/pin/set', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('pin-set', ip, 15)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid || !caller.emailVerified) {
      res.status(401).json({ error: caller.reason || 'Session parent authentifiée requise.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const familyId =
      typeof body.familyId === 'string' && body.familyId.trim()
        ? body.familyId.trim()
        : caller.familyId || '';
    const roleRaw = typeof body.role === 'string' ? body.role.trim().toLowerCase() : 'maman';
    const role: 'maman' | 'papa' | 'kid' =
      roleRaw === 'papa' ? 'papa' : roleRaw === 'kid' ? 'kid' : 'maman';
    const pin = typeof body.pin === 'string' ? body.pin : '';

    if (
      !SAFE_ID_RE.test(familyId) ||
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !isAuthorizedForFamily(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé pour ce foyer.' });
      return;
    }
    if (caller.role === 'kid') {
      res.status(403).json({ error: 'Seul un parent peut modifier un code PIN.' });
      return;
    }

    const result = setServerBackupPin(familyId, role, pin);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }

    auditLogger.record({
      eventType: 'AUTH_PIN_UPDATED',
      outcome: 'ALLOW',
      actorUid: caller.uid,
      ip,
      familyId,
      meta: { role },
    });
    res.json({ ok: true });
  });

  app.post('/api/auth/pin/verify', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('pin-verify', ip, 25)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid || !caller.emailVerified) {
      res.status(401).json({ error: caller.reason || 'Session authentifiée requise.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const familyId =
      typeof body.familyId === 'string' && body.familyId.trim()
        ? body.familyId.trim()
        : caller.familyId || '';
    const roleRaw = typeof body.role === 'string' ? body.role.trim().toLowerCase() : 'maman';
    const role: 'maman' | 'papa' | 'kid' =
      roleRaw === 'papa' ? 'papa' : roleRaw === 'kid' ? 'kid' : 'maman';
    const pin = typeof body.pin === 'string' ? body.pin : '';

    if (
      !SAFE_ID_RE.test(familyId) ||
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !hasFamilyAccess(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }
    if (caller.role === 'kid' && role !== 'kid') {
      res.status(403).json({ error: 'Un profil enfant ne peut pas vérifier le code PIN d’un parent.' });
      return;
    }
    if (!checkRateLimit(`pin-verify-acct:${familyId}:${role}`, caller.uid, 12)) {
      sendRateLimited(res);
      return;
    }

    const result = verifyServerBackupPin(familyId, role, pin);
    auditLogger.record({
      eventType: result.ok
        ? 'AUTH_PIN_VERIFIED'
        : result.tempLocked || result.requiresFullReauth
          ? 'AUTH_PIN_LOCKED'
          : 'AUTH_PIN_FAILED',
      outcome: result.ok ? 'ALLOW' : 'DENY',
      actorUid: caller.uid,
      ip,
      familyId,
      meta: {
        role,
        tempLocked: Boolean(result.tempLocked),
        requiresFullReauth: Boolean(result.requiresFullReauth),
      },
    });

    res.status(result.status).json({
      ok: result.ok,
      tempLocked: result.tempLocked ?? false,
      requiresFullReauth: result.requiresFullReauth ?? false,
      retryAfterSec: result.retryAfterSec,
      attemptsRemaining: result.attemptsRemaining,
      error: result.error,
    });
  });

  // =========================================================================
  // 3. Private Document Vault (Magic Bytes, UUID Naming, Anti-IDOR, Signed URL)
  // =========================================================================
  app.post('/api/documents/upload', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('doc-upload', ip, 20)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    if (!caller.emailVerified) {
      res.status(403).json({ error: 'Adresse e-mail vérifiée requise.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const familyId =
      typeof body.familyId === 'string' && body.familyId.trim()
        ? body.familyId.trim()
        : caller.familyId || '';
    const fileName = typeof body.fileName === 'string' ? body.fileName : 'document';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : '';
    const kidId = typeof body.kidId === 'string' && SAFE_ID_RE.test(body.kidId) ? body.kidId : undefined;
    const dataBase64Raw = typeof body.dataBase64 === 'string' ? body.dataBase64.trim() : '';

    if (!SAFE_ID_RE.test(familyId) || familyId === 'famille-capkid-demo') {
      res.status(400).json({ error: 'Identifiant famille invalide.' });
      return;
    }
    if (!isFamilyScopeMatched(caller.familyId, familyId) || !isAuthorizedForFamily(familyId, caller.uid)) {
      res.status(403).json({ error: 'Accès refusé pour cet identifiant famille.' });
      return;
    }
    if (!dataBase64Raw) {
      res.status(400).json({ error: 'Contenu du document manquant.' });
      return;
    }

    const cleanB64 = dataBase64Raw
      .replace(/^data:[a-z0-9/+.-]+;base64,/i, '')
      .replace(/\s+/g, '');
    if (!cleanB64 || cleanB64.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanB64)) {
      res.status(400).json({ error: 'Encodage Base64 invalide.' });
      return;
    }
    let buffer: Buffer;
    try {
      buffer = Buffer.from(cleanB64, 'base64');
    } catch {
      res.status(400).json({ error: 'Encodage Base64 invalide.' });
      return;
    }

    const authorizedSet = Array.from(familyAuthorizedUids.get(familyId) ?? [caller.uid]);
    const stored = validateAndStorePrivateDocument({
      familyId,
      ownerUid: caller.uid,
      authorizedUids: authorizedSet,
      kidId,
      claimedMimeType: mimeType,
      claimedFileName: fileName,
      buffer,
    });

    if (!stored.ok) {
      auditLogger.record({
        eventType: 'DOC_ACCESS_DENIED',
        outcome: 'DENY',
        actorUid: caller.uid,
        ip,
        familyId,
        meta: { reason: stored.error },
      });
      res.status(stored.status).json({ error: stored.error });
      return;
    }

    auditLogger.record({
      eventType: 'DOC_UPLOADED',
      outcome: 'ALLOW',
      actorUid: caller.uid,
      ip,
      familyId,
      resourceId: stored.record.docId,
      meta: { mimeType: stored.record.mimeType, sizeBytes: stored.record.sizeBytes },
    });

    res.status(201).json({
      docId: stored.record.docId,
      kidId: stored.record.kidId,
      displayName: stored.record.displayName,
      mimeType: stored.record.mimeType,
      sizeBytes: stored.record.sizeBytes,
      createdAt: stored.record.createdAt,
    });
  });

  app.get('/api/documents', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid || !caller.emailVerified) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    const familyId =
      typeof req.query.familyId === 'string' && req.query.familyId.trim()
        ? req.query.familyId.trim()
        : caller.familyId || '';
    const kidId =
      typeof req.query.kidId === 'string' && SAFE_ID_RE.test(req.query.kidId.trim())
        ? req.query.kidId.trim()
        : undefined;
    if (
      !SAFE_ID_RE.test(familyId) ||
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !hasFamilyAccess(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }
    auditLogger.record({
      eventType: 'DOC_LISTED',
      outcome: 'ALLOW',
      actorUid: caller.uid,
      ip,
      familyId,
    });
    res.json({ documents: listFamilyDocuments(familyId, caller.uid, kidId) });
  });

  app.post('/api/documents/:docId/signed-url', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('doc-signed-url', ip, 40)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid || !caller.emailVerified) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    const docId = String(req.params.docId || '').trim();
    const role = caller.role || 'maman';
    const authz = authorizeDocumentAccess(docId, caller.uid, role, 'read', caller.familyId);
    if (!authz.ok) {
      auditLogger.record({
        eventType: 'DOC_ACCESS_DENIED',
        outcome: 'DENY',
        actorUid: caller.uid,
        ip,
        familyId: caller.familyId || '_unknown',
        resourceId: docId,
      });
      res.status(authz.status).json({ error: authz.error });
      return;
    }

    const signed = createSignedDocumentDownloadToken(docId, caller.uid, authz.record.familyId);
    auditLogger.record({
      eventType: 'DOC_SIGNED_URL_ISSUED',
      outcome: 'ALLOW',
      actorUid: caller.uid,
      ip,
      familyId: authz.record.familyId,
      resourceId: docId,
    });
    res.json({ url: signed.url, expiresAt: new Date(signed.exp * 1000).toISOString(), ttlSec: 60 });
  });

  app.get('/api/documents/download', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('doc-download', ip, 60)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid || !caller.emailVerified) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }

    const docId = String(req.query.docId || '').trim();
    const exp = Number(req.query.exp || 0);
    const sig = String(req.query.sig || '').trim();

    const authz = authorizeDocumentAccess(
      docId,
      caller.uid,
      caller.role || 'maman',
      'read',
      caller.familyId,
    );
    if (!authz.ok) {
      auditLogger.record({
        eventType: 'DOC_ACCESS_DENIED',
        outcome: 'DENY',
        actorUid: caller.uid,
        ip,
        familyId: caller.familyId || '_unknown',
        resourceId: docId,
      });
      res.status(authz.status).json({ error: authz.error });
      return;
    }

    if (!verifySignedDocumentDownloadToken(docId, caller.uid, authz.record.familyId, exp, sig)) {
      auditLogger.record({
        eventType: 'DOC_ACCESS_DENIED',
        outcome: 'DENY',
        actorUid: caller.uid,
        ip,
        familyId: authz.record.familyId,
        resourceId: docId,
      });
      res.status(403).json({ error: 'Lien signé invalide ou expiré.' });
      return;
    }

    const buf = readPrivateDocumentBuffer(authz.record);
    if (!buf) {
      res.status(404).json({ error: 'Fichier introuvable dans le coffre privé.' });
      return;
    }

    auditLogger.record({
      eventType: 'DOC_DOWNLOADED',
      outcome: 'ALLOW',
      actorUid: caller.uid,
      ip,
      familyId: authz.record.familyId,
      resourceId: docId,
    });

    const safeHeaderName = authz.record.displayName.replace(/["\\\r\n]/g, '_');
    res.setHeader('Content-Type', authz.record.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeHeaderName}"`);
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'no-store');
    res.send(buf);
  });

  app.patch('/api/documents/:docId', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('doc-update', ip, 30)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid || !caller.emailVerified) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    const docId = String(req.params.docId || '').trim();
    const authz = authorizeDocumentAccess(
      docId,
      caller.uid,
      caller.role || 'maman',
      'update',
      caller.familyId,
    );
    if (!authz.ok) {
      auditLogger.record({
        eventType: 'DOC_ACCESS_DENIED',
        outcome: 'DENY',
        actorUid: caller.uid,
        ip,
        familyId: caller.familyId || '_unknown',
        resourceId: docId,
      });
      res.status(authz.status).json({ error: authz.error });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const kidId =
      typeof body.kidId === 'string' && SAFE_ID_RE.test(body.kidId.trim())
        ? body.kidId.trim()
        : undefined;
    const displayName =
      typeof body.displayName === 'string' && body.displayName.trim()
        ? body.displayName.trim().slice(0, 120)
        : undefined;

    if (kidId === undefined && displayName === undefined) {
      res.status(400).json({ error: 'Aucune modification valide fournie.' });
      return;
    }

    const updated = updatePrivateDocumentMetadata(docId, { kidId, displayName });
    if (!updated) {
      res.status(404).json({ error: 'Document introuvable.' });
      return;
    }

    auditLogger.record({
      eventType: 'DOC_UPDATED',
      outcome: 'ALLOW',
      actorUid: caller.uid,
      ip,
      familyId: updated.familyId,
      resourceId: docId,
      meta: { kidId: updated.kidId || 'none' },
    });

    res.json({
      doc: {
        docId: updated.docId,
        familyId: updated.familyId,
        kidId: updated.kidId,
        displayName: updated.displayName,
        mimeType: updated.mimeType,
        sizeBytes: updated.sizeBytes,
        createdAt: updated.createdAt,
      },
    });
  });

  app.delete('/api/documents/:docId', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('doc-delete', ip, 30)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid || !caller.emailVerified) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    const docId = String(req.params.docId || '').trim();
    const authz = authorizeDocumentAccess(
      docId,
      caller.uid,
      caller.role || 'maman',
      'delete',
      caller.familyId,
    );
    if (!authz.ok) {
      auditLogger.record({
        eventType: 'DOC_ACCESS_DENIED',
        outcome: 'DENY',
        actorUid: caller.uid,
        ip,
        familyId: caller.familyId || '_unknown',
        resourceId: docId,
      });
      res.status(authz.status).json({ error: authz.error });
      return;
    }

    deletePrivateDocument(docId);
    auditLogger.record({
      eventType: 'DOC_DELETED',
      outcome: 'ALLOW',
      actorUid: caller.uid,
      ip,
      familyId: authz.record.familyId,
      resourceId: docId,
    });
    res.json({ deleted: true, docId });
  });

  // =========================================================================
  // 4. Audit Trail & RGPD Export / Erasure
  // =========================================================================
  app.get('/api/audit/logs', async (req, res) => {
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid || !caller.emailVerified) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    if (caller.role === 'kid') {
      res.status(403).json({ error: 'Journal d’audit réservé aux parents.' });
      return;
    }
    const familyId =
      typeof req.query.familyId === 'string' && req.query.familyId.trim()
        ? req.query.familyId.trim()
        : caller.familyId || '';
    if (
      !SAFE_ID_RE.test(familyId) ||
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !hasFamilyAccess(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }
    res.json({ logs: auditLogger.listForFamily(familyId, 60) });
  });

  app.get('/api/rgpd/export', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('rgpd-export', ip, 10)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid || !caller.emailVerified) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    if (caller.role === 'kid') {
      res.status(403).json({ error: 'Export RGPD réservé aux parents.' });
      return;
    }
    const familyId =
      typeof req.query.familyId === 'string' && req.query.familyId.trim()
        ? req.query.familyId.trim()
        : caller.familyId || '';
    if (
      !SAFE_ID_RE.test(familyId) ||
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !hasFamilyAccess(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }

    const entry = auditLogger.record({
      eventType: 'RGPD_EXPORTED',
      outcome: 'ALLOW',
      actorUid: caller.uid,
      ip,
      familyId,
    });

    res.json({
      exportedAt: entry.timestamp,
      regulation: 'RGPD (UE 2016/679) - Droit à la portabilité',
      familyId,
      uid: caller.uid,
      activeSessions: listUserSessions(caller.uid, familyId),
      registeredPushDevices: (deviceRegistry.get(familyId) ?? []).map((d) => ({
        role: d.role,
        platform: d.platform,
        registeredAt: d.registeredAt,
      })),
      privateDocuments: listFamilyDocuments(familyId, caller.uid),
      auditTrail: auditLogger.listForFamily(familyId, 200),
    });
  });

  app.post('/api/rgpd/erase', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('rgpd-erase', ip, 5)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid || !caller.emailVerified) {
      res.status(401).json({ error: caller.reason || 'Authentification vérifiée requise.' });
      return;
    }
    if (caller.role === 'kid') {
      res.status(403).json({ error: 'Effacement RGPD réservé au propriétaire du foyer.' });
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const familyId =
      typeof body.familyId === 'string' && body.familyId.trim()
        ? body.familyId.trim()
        : caller.familyId || '';
    if (
      !SAFE_ID_RE.test(familyId) ||
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !hasFamilyAccess(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }

    const owner = familyOwnerUid.get(familyId);
    if (owner && owner !== caller.uid) {
      res.status(403).json({ error: 'Seul le propriétaire du foyer peut effacer les données serveur.' });
      return;
    }

    const deletedDocuments = eraseFamilyDocuments(familyId);
    eraseFamilySecurityState(familyId);
    deviceRegistry.delete(familyId);
    familyAuthorizedUids.delete(familyId);
    familyOwnerUid.delete(familyId);
    for (const [code, ws] of watchPairingSessions.entries()) {
      if (ws.familyId === familyId) {
        watchPairingSessions.delete(code);
      }
    }
    const purgedLogs = auditLogger.eraseFamily(familyId);

    auditLogger.record({
      eventType: 'RGPD_ERASED',
      outcome: 'ALLOW',
      actorUid: caller.uid,
      ip,
      familyId: '_erased',
      meta: { deletedDocuments, purgedLogs },
    });

    res.json({
      erased: true,
      deletedDocuments,
      purgedLogs,
    });
  });

  // =========================================================================
  // 5. Push Relay & Wi-Fi Watch Pairing Relay
  // =========================================================================
  app.post('/api/notifications/register', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('push-register', ip, 20)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    if (!caller.emailVerified || caller.role === 'kid') {
      res.status(403).json({ error: 'Compte parent vérifié requis.' });
      return;
    }

    const validation = validatePushRegistrationBody(req.body);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error || 'Requête invalide.' });
      return;
    }

    const { familyId, role, platform, fcmToken } = validation.data;
    if (
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !isAuthorizedForFamily(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé pour cet identifiant famille.' });
      return;
    }

    const list = deviceRegistry.get(familyId) ?? [];
    const entry: DeviceRegistration = {
      familyId,
      ownerUid: caller.uid,
      role,
      platform,
      fcmToken,
      registeredAt: new Date().toISOString(),
    };
    const filtered = list
      .filter((d) => !(d.ownerUid === caller.uid && d.role === role && d.platform === platform))
      .slice(-(MAX_DEVICES_PER_FAMILY - 1));
    filtered.push(entry);
    deviceRegistry.set(familyId, filtered);

    res.json({ registered: true, count: filtered.length });
  });

  app.post('/api/notifications/push', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('push-dispatch', ip, 30)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    if (!caller.emailVerified) {
      res.status(403).json({ error: 'Adresse e-mail vérifiée requise.' });
      return;
    }

    const validation = validatePushNotificationBody(req.body);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error || 'Requête invalide.' });
      return;
    }

    const { familyId, title, body, privacyLevel } = validation.data;
    if (
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !isAuthorizedForFamily(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé pour cet identifiant famille.' });
      return;
    }

    const targets = deviceRegistry.get(familyId) ?? [];
    const fcmKey = process.env.FCM_SERVER_KEY;
    let fcmSentCount = 0;

    if (fcmKey) {
      const fcmTokens = targets.map((t) => t.fcmToken).filter((t): t is string => Boolean(t));
      if (fcmTokens.length > 0) {
        try {
          await fetch('https://fcm.googleapis.com/fcm/send', {
            method: 'POST',
            signal: AbortSignal.timeout(5000),
            headers: {
              'Content-Type': 'application/json',
              Authorization: `key=${fcmKey}`,
            },
            body: JSON.stringify({
              registration_ids: fcmTokens,
              notification: { title, body },
              data: { familyId, privacyLevel },
              apns: { payload: { aps: { sound: 'default', 'mutable-content': 1 } } },
            }),
          });
          fcmSentCount = fcmTokens.length;
        } catch {
          // Keep non-fatal fallback if FCM endpoint unreachable
        }
      }
    }

    let watchDeliveredCount = 0;
    const alertItem: WatchAlertItem = {
      id: `wa_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      title,
      body,
      sentAt: new Date().toISOString(),
    };
    for (const session of watchPairingSessions.values()) {
      if (session.familyId === familyId && session.status === 'paired') {
        session.pendingAlerts = [...session.pendingAlerts, alertItem].slice(-15);
        watchDeliveredCount += 1;
      }
    }

    res.json({
      dispatched: true,
      channel: fcmSentCount > 0 ? 'fcm-apns' : 'web-service-worker-relay',
      targets: targets.length,
      fcmSentCount,
      watchDeliveredCount,
    });
  });

  app.post('/api/watch-pairing/create', async (req, res) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('watch-create', ip, 15)) {
      sendRateLimited(res);
      return;
    }
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    if (!caller.emailVerified || caller.role === 'kid') {
      res.status(403).json({ error: 'Compte parent vérifié requis.' });
      return;
    }

    const validation = validateWatchPairingCreateBody(req.body);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error || 'Requête invalide.' });
      return;
    }

    const { familyId, suggestedPlatform, label } = validation.data;
    if (
      !isFamilyScopeMatched(caller.familyId, familyId) ||
      !isAuthorizedForFamily(familyId, caller.uid)
    ) {
      res.status(403).json({ error: 'Accès refusé pour cet identifiant famille.' });
      return;
    }

    pruneExpiredWatchSessions();
    const userSessions = Array.from(watchPairingSessions.values()).filter(
      (s) => s.ownerUid === caller.uid,
    );
    if (userSessions.length >= MAX_WATCH_SESSIONS_PER_UID) {
      const oldestUserWaiting = userSessions
        .filter((s) => s.status === 'waiting')
        .sort((a, b) => a.createdAtMs - b.createdAtMs)[0];
      if (oldestUserWaiting) {
        watchPairingSessions.delete(oldestUserWaiting.code);
      } else {
        res.status(429).json({ error: 'Limite globale de montres actives atteinte pour ce compte.' });
        return;
      }
    }
    const familySessions = Array.from(watchPairingSessions.values()).filter(
      (s) => s.familyId === familyId,
    );
    if (familySessions.length >= MAX_WATCH_SESSIONS_PER_FAMILY) {
      const oldestWaiting = familySessions
        .filter((s) => s.status === 'waiting')
        .sort((a, b) => a.createdAtMs - b.createdAtMs)[0];
      if (oldestWaiting) {
        watchPairingSessions.delete(oldestWaiting.code);
      } else {
        res.status(429).json({ error: 'Limite de montres actives atteinte pour cette famille.' });
        return;
      }
    }
    if (watchPairingSessions.size >= MAX_WATCH_SESSIONS) {
      res.status(429).json({ error: 'Trop de sessions d’association actives.' });
      return;
    }

    const nowMs = Date.now();
    const code = generateWatchPairCode();
    const session: WatchPairingSession = {
      code,
      familyId,
      ownerUid: caller.uid,
      suggestedPlatform,
      label,
      status: 'waiting',
      createdAtMs: nowMs,
      expiresAtMs: nowMs + WATCH_PAIR_TTL_MS,
      pendingAlerts: [],
    };
    watchPairingSessions.set(code, session);

    res.json({
      code,
      expiresAt: new Date(session.expiresAtMs).toISOString(),
      suggestedPlatform: suggestedPlatform ?? null,
    });
  });

  app.get('/api/watch-pairing/status/:code', async (req, res) => {
    const caller = await resolveCallerAuth(req, firebaseProjectId);
    if (!caller.valid || !caller.uid) {
      res.status(401).json({ error: caller.reason || 'Authentification requise.' });
      return;
    }
    if (!caller.emailVerified) {
      res.status(403).json({ error: 'Adresse e-mail vérifiée requise.' });
      return;
    }

    const code = String(req.params.code || '').trim().toUpperCase();
    if (!WATCH_PAIR_CODE_RE.test(code)) {
      res.status(400).json({ error: 'Code invalide.' });
      return;
    }

    pruneExpiredWatchSessions();
    const session = watchPairingSessions.get(code);
    if (!session) {
      res.status(404).json({ error: 'Session expirée ou introuvable.' });
      return;
    }
    if (
      !isFamilyScopeMatched(caller.familyId, session.familyId) ||
      (session.ownerUid !== caller.uid && !hasFamilyAccess(session.familyId, caller.uid))
    ) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }

    res.json({
      code: session.code,
      status: session.status,
      expiresAt: new Date(session.expiresAtMs).toISOString(),
      watchName: session.watchName ?? null,
      platform: session.platform ?? null,
      batteryPct: session.batteryPct ?? null,
      lastSeenAt: session.lastSeenAt ?? null,
    });
  });

  app.post('/api/watch-pairing/claim', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('watch-claim', clientIp, 12)) {
      res.status(429).json({ error: 'Trop de tentatives. Patientez une minute.' });
      return;
    }

    const validation = validateWatchPairingClaimBody(req.body);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error || 'Données invalides.' });
      return;
    }

    pruneExpiredWatchSessions();
    const { code, watchName, platform, batteryPct } = validation.data;
    if (!checkRateLimit('watch-claim-code', code, 6)) {
      res.status(429).json({ error: 'Trop de tentatives sur ce code. Générez un nouveau code.' });
      return;
    }
    const session = watchPairingSessions.get(code);
    if (!session) {
      res.status(404).json({ error: 'Code expiré ou inconnu. Générez un nouveau code sur le téléphone parent.' });
      return;
    }
    if (session.status !== 'waiting') {
      res.status(409).json({ error: 'Ce code a déjà été utilisé.' });
      return;
    }

    const watchSecret = crypto.randomBytes(24).toString('hex');
    session.status = 'paired';
    session.watchSecret = watchSecret;
    session.watchName = watchName;
    session.platform = platform;
    session.batteryPct = batteryPct;
    session.lastSeenAt = new Date().toISOString();

    res.json({
      paired: true,
      code: session.code,
      watchSecret,
      watchName: session.watchName,
      platform: session.platform,
      batteryPct: session.batteryPct,
    });
  });

  app.post('/api/watch-pairing/heartbeat', (req, res) => {
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    if (!checkRateLimit('watch-heartbeat', clientIp, 60)) {
      sendRateLimited(res);
      return;
    }
    const validation = validateWatchHeartbeatBody(req.body);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error || 'Requête invalide.' });
      return;
    }

    pruneExpiredWatchSessions();
    const { code, watchSecret, batteryPct } = validation.data;
    const session = watchPairingSessions.get(code);
    if (!session || session.status !== 'paired' || !session.watchSecret) {
      res.status(404).json({ error: 'Session montre inactive.' });
      return;
    }
    if (!timingSafeHexEqual(session.watchSecret, watchSecret)) {
      res.status(401).json({ error: 'Jeton compagnon invalide.' });
      return;
    }

    if (batteryPct !== undefined) {
      session.batteryPct = batteryPct;
    }
    session.lastSeenAt = new Date().toISOString();
    const alerts = session.pendingAlerts.splice(0, session.pendingAlerts.length);

    res.json({
      ok: true,
      watchName: session.watchName,
      platform: session.platform,
      batteryPct: session.batteryPct ?? 100,
      alerts,
    });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Point de terminaison introuvable.' });
  });

  const httpServer = http.createServer(app);
  const distDir = path.resolve(process.cwd(), 'dist');
  const isProd = isProduction && fs.existsSync(path.join(distDir, 'index.html'));

  if (isProd) {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('sw.js') || filePath.endsWith('sw-push.js')) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.endsWith('.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const enableHmr = process.env.ENABLE_HMR === 'true' && process.env.DISABLE_HMR !== 'true';
    if (!enableHmr) {
      process.env.DISABLE_HMR = 'true';
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: enableHmr ? { server: httpServer } : false,
        watch: enableHmr ? {} : null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`CapKid server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
