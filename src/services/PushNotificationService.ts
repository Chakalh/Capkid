export interface PushDispatchResult {
  dispatchedServer: boolean;
  dispatchedSystemNotification: boolean;
  channel: string;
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
    try {
      const res = await fetch('/api/notifications/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          familyId,
          role,
          platform: 'web-sw',
          permission,
        }),
      });
      registeredOnServer = res.ok;
    } catch {
      registeredOnServer = false;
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

    try {
      const res = await fetch('/api/notifications/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
