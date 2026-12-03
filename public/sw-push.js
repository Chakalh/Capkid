self.addEventListener('push', (event) => {
  let payload = {
    title: 'CapKid',
    body: 'Nouvelle notification familiale',
    tag: 'capkid-push',
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      tag: payload.tag,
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
  if (event.data && event.data.type === 'CAPKID_NOTIFY') {
    const { title, body } = event.data;
    self.registration.showNotification(title || 'CapKid', {
      body: body || '',
      tag: 'capkid-bg-alert',
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      actions: [
        { action: 'open', title: 'Ouvrir' },
        { action: 'ack', title: 'Acquitter' },
      ],
    });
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
