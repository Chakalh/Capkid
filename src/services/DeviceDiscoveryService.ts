import type { WatchPlatform } from '../types/capkid';

export interface NetworkConnectionStatus {
  online: boolean;
  type: string;
  effectiveType?: string;
  downlinkMbps?: number;
  isLikelyWifi: boolean;
}

export interface WifiProbeResult {
  id: string;
  target: string;
  url: string;
  label: string;
  status: 'reachable' | 'blocked_https' | 'unreachable';
  latencyMs?: number;
  detectedName?: string;
  detectedPlatform?: WatchPlatform;
  batteryPct?: number;
  detail: string;
}

export const DEFAULT_WIFI_PROBE_TARGETS: Array<{
  label: string;
  host: string;
  platform: WatchPlatform;
}> = [
  { label: 'Minuteur CapKid (mDNS)', host: 'capkid-timer.local', platform: 'Wi-Fi CapKid' },
  { label: 'Bracelet / Hub CapKid (mDNS)', host: 'capkid-bracelet.local', platform: 'Wi-Fi CapKid' },
  { label: 'Passerelle CapKid (SoftAP)', host: '192.168.4.1', platform: 'Wi-Fi CapKid' },
  { label: 'CapKid Localhost / Relais', host: 'capkid.local', platform: 'Wi-Fi CapKid' },
];

function normalizeProbeUrl(rawInput: string): { displayTarget: string; urls: string[] } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { displayTarget: '', urls: [] };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    const clean = trimmed.replace(/\/+$/, '');
    return { displayTarget: clean, urls: [clean] };
  }

  const cleanHost = trimmed.replace(/\/+$/, '');
  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  // On HTTPS pages, try HTTPS first for LAN hosts, then HTTP fallback probe
  if (isHttpsPage) {
    return {
      displayTarget: cleanHost,
      urls: [`https://${cleanHost}`, `http://${cleanHost}`],
    };
  }
  return {
    displayTarget: cleanHost,
    urls: [`http://${cleanHost}`, `https://${cleanHost}`],
  };
}

async function probeSingleUrl(
  url: string,
  timeoutMs = 1800,
): Promise<{
  ok: boolean;
  latencyMs: number;
  blockedByHttps?: boolean;
  payload?: {
    name?: string;
    platform?: WatchPlatform;
    batteryPct?: number;
  };
}> {
  const start = performance.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${url}/capkid-status.json`, {
      method: 'GET',
      mode: 'cors',
      signal: controller.signal,
      cache: 'no-store',
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    if (res.ok) {
      try {
        const json = (await res.json()) as {
          name?: string;
          platform?: WatchPlatform;
          batteryPct?: number;
        };
        return { ok: true, latencyMs, payload: json };
      } catch {
        return { ok: true, latencyMs };
      }
    }
    return { ok: true, latencyMs };
  } catch {
    // Fallback root ping in no-cors mode to detect live HTTP/HTTPS listeners on LAN
    const fallbackController = new AbortController();
    const fallbackTimer = setTimeout(() => fallbackController.abort(), timeoutMs);
    try {
      await fetch(url, {
        method: 'GET',
        mode: 'no-cors',
        signal: fallbackController.signal,
        cache: 'no-store',
      });
      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      return { ok: true, latencyMs };
    } catch {
      const isHttpsPage =
        typeof window !== 'undefined' && window.location.protocol === 'https:';
      const isHttpTarget = url.startsWith('http://');
      return {
        ok: false,
        latencyMs: Math.max(1, Math.round(performance.now() - start)),
        blockedByHttps: isHttpsPage && isHttpTarget,
      };
    } finally {
      clearTimeout(fallbackTimer);
    }
  } finally {
    clearTimeout(timer);
  }
}

export const DeviceDiscoveryService = {
  getNetworkConnectionStatus(): NetworkConnectionStatus {
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    if (typeof navigator === 'undefined') {
      return { online: true, type: 'inconnu', isLikelyWifi: false };
    }
    const nav = navigator as Navigator & {
      connection?: {
        type?: string;
        effectiveType?: string;
        downlink?: number;
      };
    };
    const conn = nav.connection;
    const rawType = conn?.type || (online ? 'reseau-actif' : 'offline');
    const isLikelyWifi =
      rawType === 'wifi' || rawType === 'ethernet' || rawType === 'reseau-actif';

    return {
      online,
      type: rawType,
      effectiveType: conn?.effectiveType,
      downlinkMbps: conn?.downlink,
      isLikelyWifi,
    };
  },

  async probeWifiTarget(
    hostOrUrl: string,
    label?: string,
    fallbackPlatform: WatchPlatform = 'Wi-Fi CapKid',
  ): Promise<WifiProbeResult> {
    const { displayTarget, urls } = normalizeProbeUrl(hostOrUrl);
    if (urls.length === 0) {
      return {
        id: `wifi_invalid_${Date.now()}`,
        target: '',
        url: '',
        label: label || 'Adresse invalide',
        status: 'unreachable',
        detail: 'Saisissez une adresse IP locale (ex. 192.168.1.45) ou un nom mDNS (.local).',
      };
    }

    let sawHttpsBlock = false;

    for (const url of urls) {
      const attempt = await probeSingleUrl(url);
      if (attempt.ok) {
        return {
          id: `wifi_${displayTarget.replace(/[^a-zA-Z0-9]/g, '_')}`,
          target: displayTarget,
          url,
          label: attempt.payload?.name || label || displayTarget,
          status: 'reachable',
          latencyMs: attempt.latencyMs,
          detectedName: attempt.payload?.name || label || `Appareil Wi-Fi (${displayTarget})`,
          detectedPlatform: attempt.payload?.platform || fallbackPlatform,
          batteryPct: attempt.payload?.batteryPct,
          detail: `Réponse réseau détectée (${attempt.latencyMs} ms) sur ${url}`,
        };
      }
      if (attempt.blockedByHttps) {
        sawHttpsBlock = true;
      }
    }

    if (sawHttpsBlock) {
      return {
        id: `wifi_${displayTarget.replace(/[^a-zA-Z0-9]/g, '_')}`,
        target: displayTarget,
        url: urls[urls.length - 1],
        label: label || displayTarget,
        status: 'blocked_https',
        detail:
          'Bloqué par sécurité HTTPS (Mixed Content / réseau privé Chrome) ou appareil hors ligne. Vous pouvez tout de même l’associer par son adresse IP.',
      };
    }

    return {
      id: `wifi_${displayTarget.replace(/[^a-zA-Z0-9]/g, '_')}`,
      target: displayTarget,
      url: urls[0],
      label: label || displayTarget,
      status: 'unreachable',
      detail: `Aucune réponse sur ${displayTarget}. Vérifiez que le téléphone et l’appareil sont sur le même Wi-Fi.`,
    };
  },

  async scanLocalWifiTargets(customTarget?: string): Promise<WifiProbeResult[]> {
    const targets: Array<{ label: string; host: string; platform: WatchPlatform }> = [];
    const trimmedCustom = customTarget?.trim();

    if (trimmedCustom) {
      targets.push({
        label: `Cible ${trimmedCustom}`,
        host: trimmedCustom,
        platform: 'Wi-Fi CapKid',
      });
    }

    for (const t of DEFAULT_WIFI_PROBE_TARGETS) {
      if (!targets.some((existing) => existing.host === t.host)) {
        targets.push(t);
      }
    }

    return Promise.all(
      targets.map((t) => this.probeWifiTarget(t.host, t.label, t.platform)),
    );
  },
};
