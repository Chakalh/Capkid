import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import {
  validatePushNotificationBody,
  validatePushRegistrationBody,
  verifyFirebaseBearerToken,
} from './src/server/pushSecurity.ts';

interface DeviceRegistration {
  familyId: string;
  ownerUid: string;
  role: string;
  platform: string;
  fcmToken?: string;
  registeredAt: string;
}

const MAX_FAMILIES = 500;
const MAX_DEVICES_PER_FAMILY = 8;

const deviceRegistry = new Map<string, DeviceRegistration[]>();
const familyAuthorizedUids = new Map<string, Set<string>>();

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

    res.json({
      dispatched: true,
      channel: fcmSentCount > 0 ? 'fcm-apns' : 'web-service-worker-relay',
      targets: targets.length,
      fcmSentCount,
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
