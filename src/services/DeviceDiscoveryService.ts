import type { WatchPlatform } from '../types/capkid';
import { isLocalOrPrivateHost, sanitizeWifiProbeInput } from './SecuritySanitizer.ts';

export interface NetworkConnectionStatus {
  online: boolean;
  type: string;
  effectiveType?: string;
  downlinkMbps?: number;
  isLikelyWifi: boolean;
  isHttpsOrigin: boolean;
}

export type WatchWifiFilter = 'all' | WatchPlatform;

export interface WifiWatchTarget {
  label: string;
  host: string;
  platform: WatchPlatform;
  ecosystemNote: string;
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
  ecosystemNote?: string;
  batteryPct?: number;
  detail: string;
}

export interface LocalSubnetInfo {
  localIp?: string;
  subnetPrefix?: string;
  maskedByBrowser: boolean;
}

export interface WifiScanSummary {
  results: WifiProbeResult[];
  reachableCount: number;
  blockedHttpsCount: number;
  probedCount: number;
  subnetInfo: LocalSubnetInfo;
  mixedContentLimited: boolean;
}

export const DEFAULT_WIFI_WATCH_TARGETS: WifiWatchTarget[] = [
  {
    label: 'Apple Watch (watchOS)',
    host: 'apple-watch.local',
    platform: 'watchOS',
    ecosystemNote: 'Relais Wi-Fi & APNs WatchConnectivity',
  },
  {
    label: 'Samsung Galaxy Watch (Wear OS)',
    host: 'galaxy-watch.local',
    platform: 'Wear OS',
    ecosystemNote: 'Wear OS Companion / DataLayer Wi-Fi',
  },
  {
    label: 'Montre Wear OS / Android',
    host: 'wearos-watch.local',
    platform: 'Wear OS',
    ecosystemNote: 'Google Wear OS / TicWatch / Oppo / Xiaomi',
  },
  {
    label: 'Garmin (Connect IQ)',
    host: 'garmin-watch.local',
    platform: 'Garmin',
    ecosystemNote: 'Garmin Wi-Fi Sync & Connect IQ Mobile',
  },
  {
    label: 'Fitbit / Google Pixel Watch',
    host: 'fitbit-watch.local',
    platform: 'Fitbit / Pixel Watch',
    ecosystemNote: 'Fitbit Companion & Pixel Watch Wi-Fi',
  },
  {
    label: 'Montre Enfant 4G / GPS',
    host: 'montre-enfant.local',
    platform: 'Montre Enfant 4G/GPS',
    ecosystemNote: 'Relais Wi-Fi / 4G sécurisé enfant',
  },
];

export const DEFAULT_WIFI_PROBE_TARGETS = DEFAULT_WIFI_WATCH_TARGETS;

const WATCH_COMPANION_PORTS = [8080, 8443, 8123];

export function inferWifiWatchPlatform(
  input: string,
  fallback: WatchPlatform = 'Wear OS',
): WatchPlatform {
  const lower = input.toLowerCase();
  if (lower.includes('apple') || lower.includes('watchos') || lower.includes('iwatch')) {
    return 'watchOS';
  }
  if (
    lower.includes('garmin') ||
    lower.includes('fenix') ||
    lower.includes('forerunner') ||
    lower.includes('venu')
  ) {
    return 'Garmin';
  }
  if (
    lower.includes('fitbit') ||
    lower.includes('pixel') ||
    lower.includes('versa') ||
    lower.includes('sense')
  ) {
    return 'Fitbit / Pixel Watch';
  }
  if (
    lower.includes('galaxy') ||
    lower.includes('wear') ||
    lower.includes('ticwatch') ||
    lower.includes('xiaomi') ||
    lower.includes('huawei') ||
    lower.includes('oppo') ||
    lower.includes('amazfit')
  ) {
    return 'Wear OS';
  }
  if (lower.includes('enfant') || lower.includes('kid') || lower.includes('4g') || lower.includes('gps')) {
    return 'Montre Enfant 4G/GPS';
  }
  if (lower.includes('capkid') || lower.includes('192.168.4.1')) {
    return 'Wi-Fi CapKid';
  }
  return fallback;
}

function expandLocalCompanionUrls(displayTarget: string, baseUrls: string[]): string[] {
  const hasPort = /:\d+$/.test(displayTarget);
  const hostOnly = displayTarget.replace(/:\d+$/, '');
  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  if (hasPort || !isLocalOrPrivateHost(hostOnly)) {
    return baseUrls;
  }

  const expanded = [...baseUrls];
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(hostOnly);
  if (isIp) {
    for (const port of WATCH_COMPANION_PORTS) {
      if (port === 8443) {
        expanded.push(`https://${hostOnly}:${port}`);
      } else if (!isHttpsPage) {
        expanded.push(`http://${hostOnly}:${port}`);
      } else {
        expanded.push(`https://${hostOnly}:${port}`);
        expanded.push(`http://${hostOnly}:${port}`);
      }
    }
  }
  return Array.from(new Set(expanded));
}

function normalizeProbeUrl(rawInput: string): { displayTarget: string; urls: string[] } {
  const sanitized = sanitizeWifiProbeInput(rawInput);
  if (!sanitized.valid || sanitized.urls.length === 0) {
    return {
      displayTarget: sanitized.displayTarget,
      urls: sanitized.urls,
    };
  }
  return {
    displayTarget: sanitized.displayTarget,
    urls: expandLocalCompanionUrls(sanitized.displayTarget, sanitized.urls),
  };
}

async function probeSingleUrl(
  url: string,
  timeoutMs = 1100,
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
  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';
  const isHttpTarget = url.startsWith('http://');
  const hostname = (() => {
    try {
      return new URL(url).hostname;
    } catch {
      return '';
    }
  })();

  // Browsers block http:// LAN requests from https:// pages except localhost/127.0.0.1
  if (isHttpsPage && isHttpTarget && hostname !== 'localhost' && hostname !== '127.0.0.1') {
    return {
      ok: false,
      latencyMs: 1,
      blockedByHttps: true,
    };
  }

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
  inferWifiWatchPlatform,

  getNetworkConnectionStatus(): NetworkConnectionStatus {
    const online = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const isHttpsOrigin =
      typeof window !== 'undefined' && window.location.protocol === 'https:';
    if (typeof navigator === 'undefined') {
      return { online: true, type: 'inconnu', isLikelyWifi: false, isHttpsOrigin };
    }
    const nav = navigator as Navigator & {
      connection?: {
        type?: string;
        effectiveType?: string;
        downlink?: number;
      };
    };
    const conn = nav.connection;
    const rawType = conn?.type || (online ? 'wi-fi / réseau local' : 'hors-ligne');
    const isLikelyWifi =
      rawType === 'wifi' || rawType === 'ethernet' || rawType === 'wi-fi / réseau local';

    return {
      online,
      type: rawType,
      effectiveType: conn?.effectiveType,
      downlinkMbps: conn?.downlink,
      isLikelyWifi,
      isHttpsOrigin,
    };
  },

  async detectLocalLanSubnet(timeoutMs = 750): Promise<LocalSubnetInfo> {
    if (typeof window === 'undefined' || typeof RTCPeerConnection === 'undefined') {
      return { maskedByBrowser: true };
    }

    return new Promise((resolve) => {
      let settled = false;
      let pc: RTCPeerConnection | null = null;
      const finish = (info: LocalSubnetInfo) => {
        if (settled) return;
        settled = true;
        try {
          pc?.close();
        } catch {
          // Ignore close error
        }
        resolve(info);
      };

      const timer = setTimeout(() => {
        finish({ maskedByBrowser: true });
      }, timeoutMs);

      try {
        pc = new RTCPeerConnection({ iceServers: [] });
        pc.createDataChannel('capkid-lan-probe');
        pc.onicecandidate = (event) => {
          const cand = event.candidate?.candidate;
          if (!cand) {
            clearTimeout(timer);
            finish({ maskedByBrowser: true });
            return;
          }
          const ipMatch = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/.exec(cand);
          if (ipMatch) {
            const ip = ipMatch[1];
            if (isLocalOrPrivateHost(ip) && !ip.startsWith('127.')) {
              const parts = ip.split('.');
              clearTimeout(timer);
              finish({
                localIp: ip,
                subnetPrefix: `${parts[0]}.${parts[1]}.${parts[2]}`,
                maskedByBrowser: false,
              });
            }
          }
        };
        void pc
          .createOffer()
          .then((offer) => pc?.setLocalDescription(offer))
          .catch(() => {
            clearTimeout(timer);
            finish({ maskedByBrowser: true });
          });
      } catch {
        clearTimeout(timer);
        finish({ maskedByBrowser: true });
      }
    });
  },

  async probeWifiTarget(
    hostOrUrl: string,
    label?: string,
    fallbackPlatform: WatchPlatform = 'Wear OS',
    ecosystemNote?: string,
    timeoutMs = 1100,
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

    const inferredPlatform = inferWifiWatchPlatform(
      `${label || ''} ${displayTarget}`,
      fallbackPlatform,
    );

    let sawHttpsBlock = false;

    for (const url of urls) {
      const attempt = await probeSingleUrl(url, timeoutMs);
      if (attempt.ok) {
        return {
          id: `wifi_${displayTarget.replace(/[^a-zA-Z0-9]/g, '_')}`,
          target: displayTarget,
          url,
          label: attempt.payload?.name || label || displayTarget,
          status: 'reachable',
          latencyMs: attempt.latencyMs,
          detectedName: attempt.payload?.name || label || `Montre Wi-Fi (${displayTarget})`,
          detectedPlatform: attempt.payload?.platform || inferredPlatform,
          ecosystemNote,
          batteryPct: attempt.payload?.batteryPct,
          detail: `Montre détectée sur le Wi-Fi (${attempt.latencyMs} ms)`,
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
        detectedName: label || displayTarget,
        detectedPlatform: inferredPlatform,
        ecosystemNote,
        detail:
          'Bloqué par sécurité HTTPS navigateur (http:// local). Utilisez le QR Code Wi-Fi ci-dessous.',
      };
    }

    return {
      id: `wifi_${displayTarget.replace(/[^a-zA-Z0-9]/g, '_')}`,
      target: displayTarget,
      url: urls[0],
      label: label || displayTarget,
      status: 'unreachable',
      detectedName: label || displayTarget,
      detectedPlatform: inferredPlatform,
      ecosystemNote,
      detail: `Aucune réponse sur ${displayTarget}.`,
    };
  },

  async scanWifiWatchesDetailed(options?: {
    filter?: WatchWifiFilter;
    customTarget?: string;
    customPlatform?: WatchPlatform;
    onProgress?: (checked: number, total: number) => void;
  }): Promise<WifiScanSummary> {
    const filter = options?.filter ?? 'all';
    const netStatus = this.getNetworkConnectionStatus();
    const subnetInfo = await this.detectLocalLanSubnet();
    const targets: WifiWatchTarget[] = [];
    const trimmedCustom = options?.customTarget?.trim();

    if (trimmedCustom) {
      const customPlatform =
        options?.customPlatform ||
        inferWifiWatchPlatform(trimmedCustom, filter === 'all' ? 'Wear OS' : filter);
      targets.push({
        label: `Cible ${trimmedCustom}`,
        host: trimmedCustom,
        platform: customPlatform,
        ecosystemNote: `Cible Wi-Fi personnalisée (${customPlatform})`,
      });
    }

    // Add local companion endpoints (localhost bridge + common CapKid module AP + detected LAN hosts if non-HTTPS)
    if (subnetInfo.subnetPrefix && !netStatus.isHttpsOrigin) {
      for (const hostOctet of [2, 10, 20, 25, 30, 45, 50, 100, 101, 102, 105]) {
        const candidateIp = `${subnetInfo.subnetPrefix}.${hostOctet}`;
        if (candidateIp !== subnetInfo.localIp) {
          targets.push({
            label: `Appareil réseau (${candidateIp})`,
            host: candidateIp,
            platform: filter === 'all' ? 'Wear OS' : filter,
            ecosystemNote: `Détecté sur le sous-réseau ${subnetInfo.subnetPrefix}.x`,
          });
        }
      }
    }

    for (const t of DEFAULT_WIFI_WATCH_TARGETS) {
      if (filter !== 'all' && t.platform !== filter) continue;
      if (!targets.some((existing) => existing.host === t.host)) {
        targets.push(t);
      }
    }

    const total = targets.length;
    let checked = 0;
    const results: WifiProbeResult[] = [];
    const batchSize = 4;

    for (let i = 0; i < targets.length; i += batchSize) {
      const batch = targets.slice(i, i + batchSize);
      const batchRes = await Promise.all(
        batch.map(async (t) => {
          const res = await this.probeWifiTarget(
            t.host,
            t.label,
            t.platform,
            t.ecosystemNote,
            650,
          );
          checked += 1;
          options?.onProgress?.(checked, total);
          return res;
        }),
      );
      results.push(...batchRes);
    }

    const reachableCount = results.filter((r) => r.status === 'reachable').length;
    const blockedHttpsCount = results.filter((r) => r.status === 'blocked_https').length;

    return {
      results,
      reachableCount,
      blockedHttpsCount,
      probedCount: total,
      subnetInfo,
      mixedContentLimited: netStatus.isHttpsOrigin && blockedHttpsCount > 0,
    };
  },

  async scanWifiWatches(options?: {
    filter?: WatchWifiFilter;
    customTarget?: string;
    customPlatform?: WatchPlatform;
  }): Promise<WifiProbeResult[]> {
    const summary = await this.scanWifiWatchesDetailed(options);
    return summary.results;
  },

  async scanLocalWifiTargets(customTarget?: string): Promise<WifiProbeResult[]> {
    return this.scanWifiWatches({ filter: 'all', customTarget });
  },
};
