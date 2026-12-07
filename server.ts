import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';

interface DeviceRegistration {
  familyId: string;
  role: string;
  platform: string;
  fcmToken?: string;
  registeredAt: string;
}

const deviceRegistry = new Map<string, DeviceRegistration[]>();

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'capkid-push-relay' });
  });

  app.post('/api/notifications/register', (req, res) => {
    const { familyId, role, platform, fcmToken } = req.body as Partial<DeviceRegistration>;
    if (!familyId || !role) {
      res.status(400).json({ error: 'familyId et role requis' });
      return;
    }
    const list = deviceRegistry.get(familyId) ?? [];
    const entry: DeviceRegistration = {
      familyId,
      role,
      platform: platform || 'web-sw',
      fcmToken,
      registeredAt: new Date().toISOString(),
    };
    const filtered = list.filter((d) => !(d.role === role && d.platform === entry.platform));
    filtered.push(entry);
    deviceRegistry.set(familyId, filtered);
    res.json({ registered: true, count: filtered.length });
  });

  app.post('/api/notifications/push', async (req, res) => {
    const { familyId, title, body, privacyLevel } = req.body as {
      familyId?: string;
      title?: string;
      body?: string;
      privacyLevel?: string;
    };
    if (!familyId || !title) {
      res.status(400).json({ error: 'familyId et title requis' });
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
            headers: {
              'Content-Type': 'application/json',
              Authorization: `key=${fcmKey}`,
            },
            body: JSON.stringify({
              registration_ids: fcmTokens,
              notification: { title, body: body || '' },
              data: { familyId, privacyLevel: privacyLevel || 'complet' },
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
