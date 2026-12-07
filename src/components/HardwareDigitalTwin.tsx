import React from 'react';
import { BellRing, Bluetooth, CheckCircle2, Cpu, RotateCcw, Square, Trash2, Vibrate, Volume2, VolumeX, Watch } from 'lucide-react';
import { BUZZER_PATTERN_LABELS } from '../services/BleManagerService';
import { useCapKidStore } from '../store/useCapKidStore';

export const HardwareDigitalTwin: React.FC = () => {
  const ble = useCapKidStore((s) => s.ble);
  const bleUuids = useCapKidStore((s) => s.bleUuids);
  const buzzerConfig = useCapKidStore((s) => s.buzzerConfig);
  const hwLogs = useCapKidStore((s) => s.hwLogs);
  const lastWatchPayload = useCapKidStore((s) => s.lastWatchPayload);
  const adjustTimerMinutes = useCapKidStore((s) => s.adjustTimerMinutes);
  const toggleTimerRunning = useCapKidStore((s) => s.toggleTimerRunning);
  const resetTimerZero = useCapKidStore((s) => s.resetTimerZero);
  const toggleBuzzerMute = useCapKidStore((s) => s.toggleBuzzerMute);
  const triggerTimerBuzzerTest = useCapKidStore((s) => s.triggerTimerBuzzerTest);
  const stopTimerBuzzer = useCapKidStore((s) => s.stopTimerBuzzer);
  const triggerHapticTest = useCapKidStore((s) => s.triggerHapticTest);
  const simulateBraceletAck = useCapKidStore((s) => s.simulateBraceletAck);
  const discoverAndPairBluetoothDevice = useCapKidStore((s) => s.discoverAndPairBluetoothDevice);
  const clearHwLogs = useCapKidStore((s) => s.clearHwLogs);

  const mm = String(Math.floor(ble.timerSeconds / 60)).padStart(2, '0');
  const ss = String(ble.timerSeconds % 60).padStart(2, '0');
  const fraction = Math.min(1, Math.max(0, ble.timerSeconds / 3600));
  const needleRotation = fraction * 300;

  return (
    <section aria-label="Jumeau numérique matériel BLE CapKid" className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {/* Card 1: Motorized Timer Digital Twin */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div className="flex items-start justify-between gap-2 mb-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Minuteur Motorisé (XIAO nRF52840)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                24BYJ48 · DRV8834 · ITR8102 · EC11 · INA219
              </p>
            </div>
            <button
              type="button"
              onClick={() => void discoverAndPairBluetoothDevice('capkid')}
              className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-teal-600/30 dark:border-teal-400/30 bg-teal-50 dark:bg-teal-950/40 px-2.5 text-[11px] font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition-colors whitespace-nowrap shrink-0"
            >
              <Bluetooth className="h-3.5 w-3.5" />
              <span>{ble.mode === 'web_bluetooth' ? 'CapKid BLE' : 'Scanner CapKid'}</span>
            </button>
          </div>

          <div className="relative mx-auto my-3 h-[184px] w-[184px]">
            {ble.timerRunning && ble.timerSeconds > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-1 rounded-full ring-2 ring-orange-400/35 motion-safe:animate-pulse"
              />
            )}
            <svg viewBox="0 0 184 184" className="h-full w-full block">
              <circle
                cx={92}
                cy={92}
                r={82}
                className="fill-slate-50 dark:fill-slate-800/80 stroke-slate-200 dark:stroke-slate-700"
                strokeWidth={5}
              />
              {fraction > 0 && (
                <circle
                  cx={92}
                  cy={92}
                  r={82}
                  fill="none"
                  className="stroke-orange-600 dark:stroke-orange-500 transition-[stroke-dashoffset] duration-700 ease-linear"
                  strokeWidth={5}
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 82}
                  strokeDashoffset={2 * Math.PI * 82 * (1 - fraction)}
                  transform="rotate(-90 92 92)"
                />
              )}
              {Array.from({ length: 12 }).map((_, idx) => {
                const a = ((idx * 30 - 90) * Math.PI) / 180;
                const r1 = idx % 3 === 0 ? 68 : 72;
                const r2 = 77;
                return (
                  <line
                    key={idx}
                    x1={92 + r1 * Math.cos(a)}
                    y1={92 + r1 * Math.sin(a)}
                    x2={92 + r2 * Math.cos(a)}
                    y2={92 + r2 * Math.sin(a)}
                    className="stroke-slate-400 dark:stroke-slate-500"
                    strokeWidth={idx % 3 === 0 ? 2.2 : 1.4}
                    strokeLinecap="round"
                  />
                );
              })}
              <g
                style={{
                  transform: `rotate(${needleRotation}deg)`,
                  transformOrigin: '92px 92px',
                  transition: 'transform 500ms cubic-bezier(0.16, 1, 0.3, 1)',
                }}
              >
                <line
                  x1={92}
                  y1={92}
                  x2={92}
                  y2={24}
                  className="stroke-orange-600 dark:stroke-orange-500"
                  strokeWidth={3.5}
                  strokeLinecap="round"
                />
                <circle cx={92} cy={24} r={5} className="fill-orange-600 dark:fill-orange-500" />
              </g>
            </svg>
            <div className="pointer-events-none absolute inset-[42px] flex flex-col items-center justify-center rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-center">
              <div className="font-mono text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
                {mm}:{ss}
              </div>
              <div className="text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                {ble.timerRunning ? 'Moteur actif' : ble.telemetry.opticalZeroReached ? 'Zéro ITR8102' : 'Arrêté'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
            <button
              type="button"
              onClick={() => adjustTimerMinutes(-5)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-orange-500 whitespace-nowrap"
            >
              EC11 -5m
            </button>
            <button
              type="button"
              onClick={toggleTimerRunning}
              className="min-h-[40px] rounded-xl bg-orange-600 hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-600 px-4 text-xs font-bold text-white whitespace-nowrap"
            >
              {ble.timerRunning ? 'Pause' : 'Démarrer'}
            </button>
            <button
              type="button"
              onClick={() => adjustTimerMinutes(5)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-orange-500 whitespace-nowrap"
            >
              EC11 +5m
            </button>
            <button
              type="button"
              onClick={resetTimerZero}
              aria-label="Remise à zéro ITR8102"
              className="flex min-h-[40px] items-center justify-center rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 px-3 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-900/50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-3 py-2">
            <div className="flex items-center gap-2 min-w-0">
              {buzzerConfig.enabled ? (
                <Volume2
                  className={`h-4 w-4 shrink-0 ${
                    ble.buzzerActive
                      ? 'text-orange-600 dark:text-orange-400 animate-pulse'
                      : 'text-teal-700 dark:text-teal-400'
                  }`}
                />
              ) : (
                <VolumeX className="h-4 w-4 shrink-0 text-slate-400" />
              )}
              <div className="min-w-0">
                <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100 truncate">
                  Buzzer Piézo {ble.buzzerActive ? '· ACTIF' : buzzerConfig.enabled ? `· ${buzzerConfig.volumePct}%` : '· MUET'}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {BUZZER_PATTERN_LABELS[buzzerConfig.pattern]} · {buzzerConfig.freqHz} Hz
                  {ble.lastBuzzerAt ? ` · Dernier bip ${ble.lastBuzzerAt}` : ''}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleBuzzerMute}
                className="min-h-[32px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-[10.5px] font-bold text-slate-700 dark:text-slate-200"
              >
                {buzzerConfig.enabled ? 'Sourdine' : 'Activer'}
              </button>
              {ble.buzzerActive ? (
                <button
                  type="button"
                  onClick={stopTimerBuzzer}
                  className="flex min-h-[32px] items-center gap-1 rounded-lg bg-red-600 hover:bg-red-700 px-2.5 text-[10.5px] font-bold text-white"
                >
                  <Square className="h-3 w-3" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={triggerTimerBuzzerTest}
                  disabled={!buzzerConfig.enabled}
                  className="flex min-h-[32px] items-center gap-1 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 px-2.5 text-[10.5px] font-bold text-white"
                >
                  <BellRing className="h-3 w-3" />
                  <span>Bipper</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-2 text-[10.5px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
            <span>INA219: {ble.telemetry.voltageV.toFixed(2)}V / {ble.telemetry.currentMa}mA</span>
            <span>UUID: {bleUuids.timerService.slice(0, 8)}</span>
          </div>
        </div>

        {/* Card 2: Haptic Bracelet & Smartwatch SDK Envelopes */}
        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
          <div>
            <div className="flex items-start justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Bracelet Haptique &amp; SDK Montres
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  DRV2605L · KRS0611 · Connect IQ / Fitbit / watchOS
                </p>
              </div>
              <Cpu className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
            </div>

            <div className="space-y-2.5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-0.5">
                  Dernier signal haptique DRV2605L
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {ble.lastHapticLabel}
                  {ble.lastHapticEffectId ? ` · Effet #${ble.lastHapticEffectId}` : ''}
                </div>
                {ble.lastAckAt && (
                  <div className="mt-1 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                    Dernier acquittement KRS0611 à {ble.lastAckAt}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <Watch className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Enveloppes SDK Montres ({lastWatchPayload.privacyLevel})</span>
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {lastWatchPayload.formattedWatchText}
                </div>
                {lastWatchPayload.sdkEnvelopes.slice(0, 2).map((env) => (
                  <div
                    key={env.deviceName}
                    className="rounded-lg bg-slate-950/90 px-2 py-1.5 font-mono text-[10px] text-slate-200"
                  >
                    <div className="text-teal-400 font-bold">
                      {env.deviceName} · {env.sdkName}
                    </div>
                    <div className="truncate text-slate-300">{env.payloadJson}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={simulateBraceletAck}
              className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 px-3 text-xs font-bold text-white whitespace-nowrap"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Bouton KRS0611 (Acquitter)</span>
            </button>
            <button
              type="button"
              onClick={() => triggerHapticTest('rappel_rdv')}
              className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-orange-500 whitespace-nowrap"
            >
              <Vibrate className="h-4 w-4" />
              <span>Tester vibration</span>
            </button>
          </div>
        </div>
      </div>

      {/* Card 3: BLE GATT Console */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Journal BLE, Cloud Sync &amp; Push CapKid
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Trames GATT, SDK montres, synchronisation Firestore et relais Push
            </p>
          </div>
          <button
            type="button"
            onClick={clearHwLogs}
            className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Effacer</span>
          </button>
        </div>

        <div className="capkid-scroll h-[168px] overflow-y-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-200 space-y-1.5">
          {hwLogs.length === 0 ? (
            <div className="text-slate-500">Aucun événement enregistré.</div>
          ) : (
            hwLogs.map((log) => (
              <div
                key={log.id}
                className="flex items-start gap-2 border-b border-slate-800/80 pb-1 last:border-b-0"
              >
                <span className="text-slate-500 shrink-0 tabular-nums">[{log.timestamp}]</span>
                <span className="text-teal-400 font-bold shrink-0">{log.source}</span>
                <span className="text-slate-200 break-words">{log.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </section>
  );
};
