import type { WatchPlatform } from '../types/capkid';
import { auth } from './firebase';

export interface WatchPairingSessionInfo {
  code: string;
  expiresAt: string;
  pairingUrl: string;
  suggestedPlatform: WatchPlatform | null;
}

export interface WatchPairingStatusResponse {
  code: string;
  status: 'waiting' | 'paired';
  expiresAt: string;
  watchName: string | null;
  platform: WatchPlatform | null;
  batteryPct: number | null;
  lastSeenAt: string | null;
}

export interface WatchAlertMessage {
  id: string;
  title: string;
  body: string;
  sentAt: string;
}

async function getBearerHeader(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const token = await user.getIdToken();
    return token ? `Bearer ${token}` : null;
  } catch {
    return null;
  }
}

export const WatchPairingService = {
  buildPairingUrl(code: string): string {
    if (typeof window === 'undefined') return `https://localhost:3000/?watchPair=${code}`;
    return `${window.location.origin}/?watchPair=${encodeURIComponent(code)}`;
  },

  async readDeviceBatteryPct(): Promise<number> {
    try {
      const nav = navigator as Navigator & {
        getBattery?: () => Promise<{ level: number }>;
      };
      if (typeof nav.getBattery === 'function') {
        const battery = await nav.getBattery();
        return Math.max(5, Math.min(100, Math.round(battery.level * 100)));
      }
    } catch {
      // Battery Status API unavailable on iOS/desktop Safari
    }
    return 90;
  },

  async createPairingSession(
    familyId: string,
    suggestedPlatform?: WatchPlatform,
    label?: string,
  ): Promise<{ ok: true; session: WatchPairingSessionInfo } | { ok: false; error: string }> {
    const bearer = await getBearerHeader();
    if (!bearer) {
      return {
        ok: false,
        error: 'Connectez d’abord votre compte Google ou Apple pour activer le QR Code Wi-Fi.',
      };
    }
    if (!familyId || familyId === 'famille-capkid-demo') {
      return {
        ok: false,
        error: 'Identifiant famille personnel requis pour associer une montre.',
      };
    }

    try {
      const res = await fetch('/api/watch-pairing/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: bearer,
        },
        body: JSON.stringify({ familyId, suggestedPlatform, label }),
      });
      const json = (await res.json()) as {
        code?: string;
        expiresAt?: string;
        suggestedPlatform?: WatchPlatform | null;
        error?: string;
      };
      if (!res.ok || !json.code || !json.expiresAt) {
        return { ok: false, error: json.error || 'Impossible de créer le code Wi-Fi.' };
      }
      return {
        ok: true,
        session: {
          code: json.code,
          expiresAt: json.expiresAt,
          pairingUrl: this.buildPairingUrl(json.code),
          suggestedPlatform: json.suggestedPlatform ?? null,
        },
      };
    } catch {
      return { ok: false, error: 'Serveur relais CapKid momentanément indisponible.' };
    }
  },

  async pollPairingStatus(
    code: string,
  ): Promise<{ ok: true; status: WatchPairingStatusResponse } | { ok: false; error: string }> {
    const bearer = await getBearerHeader();
    if (!bearer) {
      return { ok: false, error: 'Session expirée.' };
    }
    try {
      const res = await fetch(`/api/watch-pairing/status/${encodeURIComponent(code)}`, {
        method: 'GET',
        headers: { Authorization: bearer },
        cache: 'no-store',
      });
      const json = (await res.json()) as WatchPairingStatusResponse & { error?: string };
      if (!res.ok) {
        return { ok: false, error: json.error || 'Statut indisponible.' };
      }
      return { ok: true, status: json };
    } catch {
      return { ok: false, error: 'Erreur réseau lors de la vérification.' };
    }
  },

  async claimPairingCode(
    code: string,
    watchName: string,
    platform: WatchPlatform,
    batteryPct: number,
  ): Promise<
    | {
        ok: true;
        code: string;
        watchSecret: string;
        watchName: string;
        platform: WatchPlatform;
        batteryPct: number;
      }
    | { ok: false; error: string }
  > {
    try {
      const res = await fetch('/api/watch-pairing/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, watchName, platform, batteryPct }),
      });
      const json = (await res.json()) as {
        paired?: boolean;
        code?: string;
        watchSecret?: string;
        watchName?: string;
        platform?: WatchPlatform;
        batteryPct?: number;
        error?: string;
      };
      if (!res.ok || !json.paired || !json.watchSecret || !json.code) {
        return { ok: false, error: json.error || 'Association refusée.' };
      }
      return {
        ok: true,
        code: json.code,
        watchSecret: json.watchSecret,
        watchName: json.watchName || watchName,
        platform: json.platform || platform,
        batteryPct: json.batteryPct ?? batteryPct,
      };
    } catch {
      return { ok: false, error: 'Impossible de joindre le relais Wi-Fi CapKid.' };
    }
  },

  async sendWatchHeartbeat(
    code: string,
    watchSecret: string,
    batteryPct: number,
  ): Promise<{ ok: boolean; alerts: WatchAlertMessage[] }> {
    try {
      const res = await fetch('/api/watch-pairing/heartbeat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, watchSecret, batteryPct }),
      });
      if (!res.ok) return { ok: false, alerts: [] };
      const json = (await res.json()) as { ok?: boolean; alerts?: WatchAlertMessage[] };
      return { ok: Boolean(json.ok), alerts: json.alerts ?? [] };
    } catch {
      return { ok: false, alerts: [] };
    }
  },
};
