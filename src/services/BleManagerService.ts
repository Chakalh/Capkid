import { DEFAULT_BLE_UUIDS } from '../data/schoolHolidays';
import type {
  BleUuidConfig,
  BuzzerConfig,
  BuzzerPattern,
  HapticSignatureConfig,
  TimerTelemetry,
} from '../types/capkid';

export type TimerControlCommand = 'START' | 'PAUSE' | 'RESET_ZERO';
export type BuzzerCommandMode = 'CONFIG' | 'TEST' | 'STOP' | 'END_ALERT';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BUZZER_PATTERN_CODE: Record<BuzzerPattern, number> = {
  court: 1,
  double: 2,
  melodie: 3,
  continu: 4,
};

export const BUZZER_PATTERN_LABELS: Record<BuzzerPattern, string> = {
  court: 'Bip court',
  double: 'Double bip',
  melodie: 'Mélodie douce',
  continu: 'Continu (3s)',
};

export const BleManagerService = {
  isValidUuid(uuid: string): boolean {
    return UUID_REGEX.test(uuid.trim());
  },

  isWebBluetoothAvailable(): boolean {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  },

  encodeSecondsPayload(seconds: number): Uint8Array {
    const clamped = Math.max(0, Math.min(3600, Math.round(seconds)));
    const buffer = new ArrayBuffer(2);
    new DataView(buffer).setUint16(0, clamped, true);
    return new Uint8Array(buffer);
  },

  encodeControlCommand(command: TimerControlCommand): Uint8Array {
    return new TextEncoder().encode(command);
  },

  encodeHapticEffect(effectId: number): Uint8Array {
    return new Uint8Array([Math.max(1, Math.min(123, effectId))]);
  },

  computeSimulatedTelemetry(
    seconds: number,
    running: boolean,
    homing = false,
  ): TimerTelemetry {
    const maxSteps = 2048;
    const encoderPositionSteps = Math.round((seconds / 3600) * maxSteps);
    if (homing) {
      return {
        voltageV: 3.84,
        currentMa: 168,
        motorState: 'HOMING_ITR8102',
        opticalZeroReached: true,
        encoderPositionSteps: 0,
      };
    }
    return {
      voltageV: running ? 3.82 : 3.86,
      currentMa: running ? 142 : 18,
      motorState: running ? 'STEPPING' : 'IDLE',
      opticalZeroReached: seconds === 0,
      encoderPositionSteps,
    };
  },

  formatHapticLog(config: HapticSignatureConfig, uuids: BleUuidConfig = DEFAULT_BLE_UUIDS): string {
    return `WRITE HAPTIC_TRIGGER (${uuids.hapticTrigger.slice(0, 8)}) -> DRV2605L #${config.drv2605EffectId} (${config.label})`;
  },

  encodeBuzzerPayload(
    config: BuzzerConfig,
    mode: BuzzerCommandMode = 'CONFIG',
  ): Uint8Array {
    const modeCode = mode === 'CONFIG' ? 0 : mode === 'TEST' ? 1 : mode === 'END_ALERT' ? 2 : 3;
    const clampedVol = Math.max(0, Math.min(100, Math.round(config.volumePct)));
    const clampedFreq = Math.max(500, Math.min(6000, Math.round(config.freqHz)));
    const buffer = new ArrayBuffer(6);
    const view = new DataView(buffer);
    view.setUint8(0, modeCode);
    view.setUint8(1, config.enabled ? 1 : 0);
    view.setUint8(2, clampedVol);
    view.setUint8(3, BUZZER_PATTERN_CODE[config.pattern] ?? 2);
    view.setUint16(4, clampedFreq, true);
    return new Uint8Array(buffer);
  },

  formatBuzzerLog(
    config: BuzzerConfig,
    action: string,
    uuids: BleUuidConfig = DEFAULT_BLE_UUIDS,
  ): string {
    const patternLabel = BUZZER_PATTERN_LABELS[config.pattern];
    const status = config.enabled ? `${config.volumePct}% · ${patternLabel} · ${config.freqHz}Hz` : 'MUET';
    return `WRITE BUZZER_CONTROL (${uuids.buzzerControl.slice(0, 8)}) -> ${action} [${status}]`;
  },

  playWebAudioBuzzerPreview(config: BuzzerConfig): number {
    if (!config.enabled || config.volumePct <= 0) {
      return 0;
    }

    const baseFreq = Math.max(500, Math.min(6000, config.freqHz));
    const notes: Array<{ offsetMs: number; durationMs: number; freq: number }> =
      config.pattern === 'court'
        ? [{ offsetMs: 0, durationMs: 180, freq: baseFreq }]
        : config.pattern === 'double'
          ? [
              { offsetMs: 0, durationMs: 150, freq: baseFreq },
              { offsetMs: 240, durationMs: 180, freq: baseFreq },
            ]
          : config.pattern === 'melodie'
            ? [
                { offsetMs: 0, durationMs: 140, freq: Math.round(baseFreq * 0.85) },
                { offsetMs: 170, durationMs: 140, freq: baseFreq },
                { offsetMs: 340, durationMs: 240, freq: Math.round(baseFreq * 1.18) },
              ]
            : [{ offsetMs: 0, durationMs: 900, freq: baseFreq }];

    const totalMs = Math.max(...notes.map((n) => n.offsetMs + n.durationMs));

    if (typeof window === 'undefined') {
      return totalMs;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

    if (!AudioCtx) {
      return totalMs;
    }

    try {
      const ctx = new AudioCtx();
      const gainLevel = Math.max(0.02, Math.min(0.28, (config.volumePct / 100) * 0.25));
      const now = ctx.currentTime;

      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(n.freq, now + n.offsetMs / 1000);

        const startSec = now + n.offsetMs / 1000;
        const endSec = startSec + n.durationMs / 1000;
        gain.gain.setValueAtTime(0.001, startSec);
        gain.gain.exponentialRampToValueAtTime(gainLevel, startSec + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, endSec);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(startSec);
        osc.stop(endSec + 0.02);
      });

      setTimeout(() => {
        void ctx.close().catch(() => {});
      }, totalMs + 150);
    } catch {
      // Ignore Web Audio autoplay blocks if triggered outside gesture
    }

    return totalMs;
  },

  generateDartBleUuidsFile(uuids: BleUuidConfig): string {
    return `/// Aligné avec le firmware Seeed XIAO nRF52840 CapKid
class CapKidBleUuids {
  static const String timerService = '${uuids.timerService}';
  static const String timerSetSeconds = '${uuids.timerSetSeconds}';
  static const String timerControl = '${uuids.timerControl}';
  static const String telemetry = '${uuids.telemetry}';
  static const String buzzerControl = '${uuids.buzzerControl}';

  static const String braceletService = '${uuids.braceletService}';
  static const String hapticTrigger = '${uuids.hapticTrigger}';
  static const String buttonAck = '${uuids.buttonAck}';
}
`;
  },

  generateFirmwareHeaderFile(uuids: BleUuidConfig): string {
    return `// capkid_ble_uuids.h — Seeed XIAO nRF52840
#pragma once
#define CAPKID_TIMER_SERVICE_UUID      "${uuids.timerService}"
#define CAPKID_TIMER_SET_SECONDS_UUID  "${uuids.timerSetSeconds}"
#define CAPKID_TIMER_CONTROL_UUID      "${uuids.timerControl}"
#define CAPKID_TELEMETRY_UUID          "${uuids.telemetry}"
#define CAPKID_BUZZER_CONTROL_UUID     "${uuids.buzzerControl}"
#define CAPKID_BRACELET_SERVICE_UUID   "${uuids.braceletService}"
#define CAPKID_HAPTIC_TRIGGER_UUID     "${uuids.hapticTrigger}"
#define CAPKID_BUTTON_ACK_UUID         "${uuids.buttonAck}"
`;
  },

  async checkBluetoothAvailability(): Promise<{
    supported: boolean;
    available: boolean;
    reason?: string;
  }> {
    if (!this.isWebBluetoothAvailable()) {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
      const isAppleMobile =
        /iphone|ipad|ipod/.test(ua) ||
        (typeof navigator !== 'undefined' &&
          navigator.platform === 'MacIntel' &&
          navigator.maxTouchPoints > 1);
      return {
        supported: false,
        available: false,
        reason: isAppleMobile
          ? 'Safari iOS ne prend pas en charge Web Bluetooth : utilisez le navigateur Bluefy (App Store) ou la version Apple iOS compilée sur GitHub.'
          : 'Web Bluetooth n’est pas disponible sur ce navigateur (utilisez Google Chrome sur Android/Mac/PC ou Bluefy sur iOS).',
      };
    }
    try {
      const nav = navigator as Navigator & {
        bluetooth?: { getAvailability?: () => Promise<boolean> };
      };
      const available = nav.bluetooth?.getAvailability
        ? await nav.bluetooth.getAvailability()
        : true;
      return {
        supported: true,
        available,
        reason: available
          ? undefined
          : 'Adaptateur Bluetooth désactivé ou permission refusée sur cet appareil.',
      };
    } catch {
      return { supported: true, available: true };
    }
  },

  inferPlatformFromName(name: string): 'watchOS' | 'Wear OS' | 'Garmin' | 'Fitbit / Pixel Watch' | 'BLE CapKid' {
    const lower = name.toLowerCase();
    if (lower.includes('garmin') || lower.includes('forerunner') || lower.includes('fenix') || lower.includes('venu')) {
      return 'Garmin';
    }
    if (lower.includes('fitbit') || lower.includes('pixel watch') || lower.includes('versa') || lower.includes('charge')) {
      return 'Fitbit / Pixel Watch';
    }
    if (lower.includes('galaxy') || lower.includes('wear') || lower.includes('ticwatch') || lower.includes('fossil')) {
      return 'Wear OS';
    }
    if (lower.includes('apple') || lower.includes('watch')) {
      return 'watchOS';
    }
    return 'BLE CapKid';
  },

  async scanNearbyBluetoothDevice(
    options: {
      mode?: 'capkid';
      uuids?: BleUuidConfig;
    } = {},
  ): Promise<{
    connected: boolean;
    cancelled?: boolean;
    deviceId?: string;
    deviceName?: string;
    batteryPct?: number;
    gattConnected?: boolean;
    platform?: 'watchOS' | 'Wear OS' | 'Garmin' | 'Fitbit / Pixel Watch' | 'BLE CapKid';
    message: string;
  }> {
    const uuids = options.uuids ?? DEFAULT_BLE_UUIDS;
    if (!this.isWebBluetoothAvailable()) {
      const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : '';
      const isAppleMobile =
        /iphone|ipad|ipod/.test(ua) ||
        (typeof navigator !== 'undefined' &&
          navigator.platform === 'MacIntel' &&
          navigator.maxTouchPoints > 1);
      return {
        connected: false,
        message: isAppleMobile
          ? 'Safari iOS bloque Web Bluetooth : ouvrez CapKid dans Bluefy (App Store) ou installez la version Apple iOS (.ipa) depuis GitHub.'
          : 'Web Bluetooth indisponible dans ce navigateur (ouvrez CapKid sur Google Chrome Android/Mac/PC ou Bluefy sur iOS).',
      };
    }

    try {
      const nav = navigator as Navigator & {
        bluetooth: {
          requestDevice: (opts: {
            filters: Array<{ namePrefix?: string; services?: string[] }>;
            optionalServices?: string[];
          }) => Promise<{
            id?: string;
            name?: string;
            gatt?: {
              connected?: boolean;
              connect: () => Promise<{
                getPrimaryService: (service: string) => Promise<{
                  getCharacteristic: (char: string) => Promise<{
                    readValue: () => Promise<DataView>;
                  }>;
                }>;
              }>;
            };
          }>;
        };
      };

      const optionalServices = [
        uuids.timerService,
        uuids.braceletService,
        'battery_service',
        'device_information',
      ];

      const requestOpts = {
        filters: [
          { namePrefix: 'CapKid' },
          { namePrefix: 'CAPKID' },
          { namePrefix: 'XIAO' },
          { services: [uuids.timerService] },
          { services: [uuids.braceletService] },
        ],
        optionalServices,
      };

      const device = await nav.bluetooth.requestDevice(requestOpts);
      const deviceName = device.name?.trim() || 'Appareil CapKid BLE';
      const platform = 'BLE CapKid' as const;

      let gattConnected = false;
      let batteryPct: number | undefined;

      if (device.gatt) {
        try {
          const server = await device.gatt.connect();
          gattConnected = true;
          try {
            const batteryService = await server.getPrimaryService('battery_service');
            const batteryChar = await batteryService.getCharacteristic('battery_level');
            const value = await batteryChar.readValue();
            batteryPct = value.getUint8(0);
          } catch {
            // Device does not expose standard Battery Service (0x180F)
          }
        } catch {
          // Some watches/bracelets expose advertisement ID without open GATT profile
        }
      }

      return {
        connected: true,
        deviceId: device.id,
        deviceName,
        batteryPct,
        gattConnected,
        platform,
        message: gattConnected
          ? `Appareil BLE connecté : ${deviceName}${batteryPct !== undefined ? ` (${batteryPct}%)` : ''}`
          : `Appareil BLE détecté et associé : ${deviceName}`,
      };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotFoundError') {
        return {
          connected: false,
          cancelled: true,
          message: 'Recherche Bluetooth annulée ou aucun appareil sélectionné.',
        };
      }
      if (name === 'SecurityError') {
        return {
          connected: false,
          message:
            'Accès Bluetooth bloqué par les permissions du navigateur ou l’iframe (ouvrez CapKid dans Chrome).',
        };
      }
      return {
        connected: false,
        message:
          err instanceof Error
            ? `Erreur scan Bluetooth : ${err.message}`
            : 'Échec de la recherche Bluetooth BLE.',
      };
    }
  },

  async requestRealWebBluetoothTimer(
    uuids: BleUuidConfig = DEFAULT_BLE_UUIDS,
  ): Promise<{ connected: boolean; deviceName?: string; message: string }> {
    const res = await this.scanNearbyBluetoothDevice({ mode: 'capkid', uuids });
    return {
      connected: res.connected,
      deviceName: res.deviceName,
      message: res.connected
        ? res.message
        : res.cancelled
          ? 'Aucun périphérique physique sélectionné — maintien du mode Simulateur BLE.'
          : res.message,
    };
  },
};
