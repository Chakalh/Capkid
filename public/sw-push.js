function clampNotificationText(value, fallback, maxLen) {
  if (typeof value !== 'string') return fallback;
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return clean ? clean.slice(0, maxLen) : fallback;
}

self.addEventListener('push', (event) => {
  let title = 'CapKid';
  let body = 'Nouvelle notification familiale';
  let tag = 'capkid-push';

  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        title = clampNotificationText(parsed.title, title, 100);
        body = clampNotificationText(parsed.body, body, 240);
        if (typeof parsed.tag === 'string' && /^[a-zA-Z0-9_-]{1,40}$/.test(parsed.tag)) {
          tag = parsed.tag;
        }
      }
    }
  } catch {
    if (event.data) {
      body = clampNotificationText(event.data.text(), body, 240);
    }
  }

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      requireInteraction: false,
      actions: [
        { action: 'open', title: 'Ouvrir CapKid' },
        { action: 'ack', title: 'Acquitter' },
      ],
    }),
  );
});

self.addEventListener('message', (event) => {
  if (event.origin && event.origin !== self.location.origin) {
    return;
  }
  if (event.data && typeof event.data === 'object' && event.data.type === 'CAPKID_NOTIFY') {
    const title = clampNotificationText(event.data.title, 'CapKid', 100);
    const body = clampNotificationText(event.data.body, '', 240);
    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        tag: 'capkid-bg-alert',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        actions: [
          { action: 'open', title: 'Ouvrir' },
          { action: 'ack', title: 'Acquitter' },
        ],
      }),
    );
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      if (clients.length > 0) {
        return clients[0].focus();
      }
      return self.clients.openWindow('/');
    }),
  );
});
