import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'node:crypto';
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
const MAX_DEVICES_PER_FAMILY = 8;
const MAX_WATCH_SESSIONS = 300;
const WATCH_PAIR_TTL_MS = 10 * 60 * 1000;
const PAIR_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const deviceRegistry = new Map<string, DeviceRegistration[]>();
const familyAuthorizedUids = new Map<string, Set<string>>();
const watchPairingSessions = new Map<string, WatchPairingSession>();
const claimAttemptsByIp = new Map<string, { count: number; resetAtMs: number }>();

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
        : nowMs - (session.lastSeenAt ? Date.parse(session.lastSeenAt) : session.createdAtMs) > 24 * 60 * 60 * 1000;
    if (idleExpired) {
      watchPairingSessions.delete(code);
    }
  }
}

function checkClaimRateLimit(ip: string, nowMs = Date.now()): boolean {
  const key = ip || 'unknown';
  const entry = claimAttemptsByIp.get(key);
  if (!entry || nowMs > entry.resetAtMs) {
    if (claimAttemptsByIp.size > 1000) {
      claimAttemptsByIp.clear();
    }
    claimAttemptsByIp.set(key, { count: 1, resetAtMs: nowMs + 60_000 });
    return true;
  }
  if (entry.count >= 12) {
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

function isAuthorizedForFamily(familyId: string, uid: string): boolean {
  const existingOwners = familyAuthorizedUids.get(familyId);
  if (!existingOwners) {
    if (familyAuthorizedUids.size >= MAX_FAMILIES) {
      return false;
    }
    familyAuthorizedUids.set(familyId, new Set([uid]));
    return true;
  }
  return existingOwners.has(uid);
}

async function startServer() {
  const app = express();
  const firebaseProjectId = loadFirebaseProjectId();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'geolocation=(), camera=(), microphone=()');
    next();
  });
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'capkid-push-relay' });
  });

  app.post('/api/notifications/register', async (req, res) => {
    const authResult = await verifyFirebaseBearerToken(req.headers.authorization, firebaseProjectId);
    if (!authResult.valid || !authResult.uid) {
      res.status(401).json({ error: authResult.reason || 'Authentification requise.' });
      return;
    }
    if (!authResult.emailVerified) {
      res.status(403).json({ error: 'Adresse e-mail vérifiée requise.' });
      return;
    }

    const validation = validatePushRegistrationBody(req.body);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error || 'Requête invalide.' });
      return;
    }

    const { familyId, role, platform, fcmToken } = validation.data;
    if (!isAuthorizedForFamily(familyId, authResult.uid)) {
      res.status(403).json({ error: 'Accès refusé pour cet identifiant famille.' });
      return;
    }

    const list = deviceRegistry.get(familyId) ?? [];
    const entry: DeviceRegistration = {
      familyId,
      ownerUid: authResult.uid,
      role,
      platform,
      fcmToken,
      registeredAt: new Date().toISOString(),
    };
    const filtered = list
      .filter((d) => !(d.ownerUid === authResult.uid && d.role === role && d.platform === platform))
      .slice(-(MAX_DEVICES_PER_FAMILY - 1));
    filtered.push(entry);
    deviceRegistry.set(familyId, filtered);

    res.json({ registered: true, count: filtered.length });
  });

  app.post('/api/notifications/push', async (req, res) => {
    const authResult = await verifyFirebaseBearerToken(req.headers.authorization, firebaseProjectId);
    if (!authResult.valid || !authResult.uid) {
      res.status(401).json({ error: authResult.reason || 'Authentification requise.' });
      return;
    }
    if (!authResult.emailVerified) {
      res.status(403).json({ error: 'Adresse e-mail vérifiée requise.' });
      return;
    }

    const validation = validatePushNotificationBody(req.body);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error || 'Requête invalide.' });
      return;
    }

    const { familyId, title, body, privacyLevel } = validation.data;
    if (!isAuthorizedForFamily(familyId, authResult.uid)) {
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
    const authResult = await verifyFirebaseBearerToken(req.headers.authorization, firebaseProjectId);
    if (!authResult.valid || !authResult.uid) {
      res.status(401).json({ error: authResult.reason || 'Authentification requise.' });
      return;
    }
    if (!authResult.emailVerified) {
      res.status(403).json({ error: 'Adresse e-mail vérifiée requise.' });
      return;
    }

    const validation = validateWatchPairingCreateBody(req.body);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error || 'Requête invalide.' });
      return;
    }

    const { familyId, suggestedPlatform, label } = validation.data;
    if (!isAuthorizedForFamily(familyId, authResult.uid)) {
      res.status(403).json({ error: 'Accès refusé pour cet identifiant famille.' });
      return;
    }

    pruneExpiredWatchSessions();
    if (watchPairingSessions.size >= MAX_WATCH_SESSIONS) {
      res.status(429).json({ error: 'Trop de sessions d’association actives.' });
      return;
    }

    const nowMs = Date.now();
    const code = generateWatchPairCode();
    const session: WatchPairingSession = {
      code,
      familyId,
      ownerUid: authResult.uid,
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
    const authResult = await verifyFirebaseBearerToken(req.headers.authorization, firebaseProjectId);
    if (!authResult.valid || !authResult.uid) {
      res.status(401).json({ error: authResult.reason || 'Authentification requise.' });
      return;
    }
    if (!authResult.emailVerified) {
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
    if (!isAuthorizedForFamily(session.familyId, authResult.uid)) {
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
    if (!checkClaimRateLimit(clientIp)) {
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
    const validation = validateWatchHeartbeatBody(req.body);
    if (!validation.ok || !validation.data) {
      res.status(400).json({ error: validation.error || 'Requête invalide.' });
      return;
    }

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
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(distDir, 'index.html'));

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
