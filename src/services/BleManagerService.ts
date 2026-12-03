import { DEFAULT_BLE_UUIDS } from '../data/schoolHolidays';
import type { BleUuidConfig, HapticSignatureConfig, TimerTelemetry } from '../types/capkid';

export type TimerControlCommand = 'START' | 'PAUSE' | 'RESET_ZERO';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

  generateDartBleUuidsFile(uuids: BleUuidConfig): string {
    return `/// Aligné avec le firmware Seeed XIAO nRF52840 CapKid
class CapKidBleUuids {
  static const String timerService = '${uuids.timerService}';
  static const String timerSetSeconds = '${uuids.timerSetSeconds}';
  static const String timerControl = '${uuids.timerControl}';
  static const String telemetry = '${uuids.telemetry}';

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
#define CAPKID_BRACELET_SERVICE_UUID   "${uuids.braceletService}"
#define CAPKID_HAPTIC_TRIGGER_UUID     "${uuids.hapticTrigger}"
#define CAPKID_BUTTON_ACK_UUID         "${uuids.buttonAck}"
`;
  },

  async requestRealWebBluetoothTimer(
    uuids: BleUuidConfig = DEFAULT_BLE_UUIDS,
  ): Promise<{ connected: boolean; deviceName?: string; message: string }> {
    if (!this.isWebBluetoothAvailable()) {
      return {
        connected: false,
        message: 'Web Bluetooth indisponible dans ce navigateur — simulateur nRF52840 actif.',
      };
    }
    try {
      const nav = navigator as Navigator & {
        bluetooth: {
          requestDevice: (opts: { filters: Array<{ namePrefix: string }>; optionalServices: string[] }) => Promise<{ name?: string }>;
        };
      };
      const device = await nav.bluetooth.requestDevice({
        filters: [{ namePrefix: 'CapKid' }],
        optionalServices: [uuids.timerService, uuids.braceletService],
      });
      return {
        connected: true,
        deviceName: device.name || 'CapKid-Timer',
        message: `Connecté en BLE réel à ${device.name || 'CapKid-Timer'} (${uuids.timerService.slice(0, 8)})`,
      };
    } catch (err) {
      return {
        connected: false,
        message:
          err instanceof Error && err.name === 'NotFoundError'
            ? 'Aucun périphérique physique sélectionné — maintien du mode Simulateur BLE.'
            : 'Appairage BLE annulé — maintien du mode Simulateur BLE.',
      };
    }
  },
};
