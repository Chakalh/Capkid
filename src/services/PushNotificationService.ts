import { auth } from './firebase';

export interface PushDispatchResult {
  dispatchedServer: boolean;
  dispatchedSystemNotification: boolean;
  channel: string;
}

async function getAuthBearerHeader(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const token = await user.getIdToken();
    return token ? `Bearer ${token}` : null;
  } catch {
    return null;
  }
}

export const PushNotificationService = {
  isSupported(): boolean {
    return typeof window !== 'undefined' && 'Notification' in window;
  },

  getPermissionStatus(): NotificationPermission | 'unsupported' {
    if (!this.isSupported()) return 'unsupported';
    return Notification.permission;
  },

  async registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
      return null;
    }
    try {
      const existing = await navigator.serviceWorker.getRegistration();
      if (existing) return existing;
      return await navigator.serviceWorker.ready;
    } catch {
      return null;
    }
  },

  async requestPermissionAndRegister(familyId: string, role: string): Promise<{
    permission: NotificationPermission | 'unsupported';
    registeredOnServer: boolean;
  }> {
    if (!this.isSupported()) {
      return { permission: 'unsupported', registeredOnServer: false };
    }
    const permission = await Notification.requestPermission();
    await this.registerServiceWorker();

    let registeredOnServer = false;
    const authHeader = await getAuthBearerHeader();
    if (authHeader && familyId !== 'famille-capkid-demo') {
      try {
        const res = await fetch('/api/notifications/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
          },
          body: JSON.stringify({
            familyId,
            role,
            platform: 'web-sw',
          }),
        });
        registeredOnServer = res.ok;
      } catch {
        registeredOnServer = false;
      }
    }

    return { permission, registeredOnServer };
  },

  async dispatchParentPush(
    familyId: string,
    title: string,
    body: string,
    privacyLevel: string,
  ): Promise<PushDispatchResult> {
    let dispatchedServer = false;
    let channel = 'local';

    const authHeader = await getAuthBearerHeader();
    if (authHeader && familyId !== 'famille-capkid-demo') {
      try {
        const res = await fetch('/api/notifications/push', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: authHeader,
          },
          body: JSON.stringify({ familyId, title, body, privacyLevel }),
        });
        if (res.ok) {
          const json = (await res.json()) as { channel?: string };
          dispatchedServer = true;
          channel = json.channel || 'server-push';
        }
      } catch {
        dispatchedServer = false;
      }
    }

    let dispatchedSystemNotification = false;
    if (this.isSupported() && Notification.permission === 'granted') {
      try {
        const reg = await navigator.serviceWorker?.ready;
        if (reg?.active) {
          reg.active.postMessage({ type: 'CAPKID_NOTIFY', title, body });
          dispatchedSystemNotification = true;
        } else {
          new Notification(title, { body });
          dispatchedSystemNotification = true;
        }
      } catch {
        dispatchedSystemNotification = false;
      }
    }

    return {
      dispatchedServer,
      dispatchedSystemNotification,
      channel,
    };
  },
};
