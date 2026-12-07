import React, { useEffect, useState } from 'react';
import { BatteryCharging, BellRing, CheckCircle2, Loader2, Watch, Wifi } from 'lucide-react';
import {
  WatchPairingService,
  type WatchAlertMessage,
} from '../services/WatchPairingService';
import type { WatchPlatform } from '../types/capkid';

interface WatchCompanionScreenProps {
  initialCode: string;
  onExitWatchMode: () => void;
}

const WATCH_PLATFORM_OPTIONS: Array<{ value: WatchPlatform; label: string }> = [
  { value: 'Wear OS', label: 'Samsung Galaxy Watch / Wear OS' },
  { value: 'watchOS', label: 'Apple Watch (watchOS)' },
  { value: 'Garmin', label: 'Garmin' },
  { value: 'Fitbit / Pixel Watch', label: 'Fitbit / Google Pixel Watch' },
  { value: 'Montre Enfant 4G/GPS', label: 'Montre Enfant 4G / GPS' },
];

export const WatchCompanionScreen: React.FC<WatchCompanionScreenProps> = ({
  initialCode,
  onExitWatchMode,
}) => {
  const [code, setCode] = useState(initialCode.toUpperCase());
  const [watchName, setWatchName] = useState('Ma montre connectée');
  const [platform, setPlatform] = useState<WatchPlatform>('Wear OS');
  const [batteryPct, setBatteryPct] = useState(90);
  const [pairing, setPairing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [watchSecret, setWatchSecret] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<WatchAlertMessage[]>([]);
  const [lastSyncText, setLastSyncText] = useState<string>('');

  useEffect(() => {
    void WatchPairingService.readDeviceBatteryPct().then((pct) => setBatteryPct(pct));
  }, []);

  useEffect(() => {
    if (!watchSecret || !code) return;
    let cancelled = false;
    const tick = async () => {
      const pct = await WatchPairingService.readDeviceBatteryPct();
      if (!cancelled) setBatteryPct(pct);
      const hb = await WatchPairingService.sendWatchHeartbeat(code, watchSecret, pct);
      if (cancelled) return;
      if (hb.ok) {
        setLastSyncText(new Date().toTimeString().slice(0, 8));
        if (hb.alerts.length > 0) {
          setAlerts((prev) => [...hb.alerts.reverse(), ...prev].slice(0, 12));
        }
      }
    };
    void tick();
    const timer = setInterval(() => void tick(), 4000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [watchSecret, code]);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setPairing(true);
    setError(null);
    const res = await WatchPairingService.claimPairingCode(
      code.trim().toUpperCase(),
      watchName.trim() || 'Montre CapKid',
      platform,
      batteryPct,
    );
    setPairing(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setCode(res.code);
    setWatchName(res.watchName);
    setPlatform(res.platform);
    setBatteryPct(res.batteryPct);
    setWatchSecret(res.watchSecret);
    setLastSyncText(new Date().toTimeString().slice(0, 8));
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl border border-slate-800 bg-slate-900 p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-teal-600/20 text-teal-400">
              <Watch className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight text-white">
                CapKid Montre · Wi-Fi
              </h1>
              <p className="text-[11px] text-slate-400">
                Mode compagnon temps réel
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onExitWatchMode}
            className="rounded-xl border border-slate-700 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 hover:bg-slate-800"
          >
            App parent
          </button>
        </div>

        {!watchSecret ? (
          <form onSubmit={(e) => void handleClaim(e)} className="space-y-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Code Wi-Fi à 6 caractères
              </label>
              <input
                type="text"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="EX: A7K9M2"
                className="w-full min-h-[46px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-center font-mono text-lg font-extrabold tracking-[0.25em] text-teal-400 uppercase"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Nom de la montre
              </label>
              <input
                type="text"
                maxLength={60}
                value={watchName}
                onChange={(e) => setWatchName(e.target.value)}
                placeholder="Ex. Galaxy Watch de Léo"
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                Marque / Système
              </label>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value as WatchPlatform)}
                className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-slate-950 px-3 text-xs text-white"
              >
                {WATCH_PLATFORM_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {error && (
              <p className="rounded-xl border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={pairing || code.trim().length !== 6}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 px-4 text-xs font-bold text-white transition-colors"
            >
              {pairing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wifi className="h-4 w-4" />}
              <span>{pairing ? 'Connexion…' : 'Associer cette montre en Wi-Fi'}</span>
            </button>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl border border-emerald-800/60 bg-emerald-950/30 p-3.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{watchName}</span>
                </div>
                <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-300 tabular-nums">
                  <BatteryCharging className="h-3.5 w-3.5" />
                  {batteryPct}%
                </span>
              </div>
              <div className="text-[11px] text-slate-300">
                {platform} · Code {code} · Sync {lastSyncText || 'active'}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-200">
                <BellRing className="h-3.5 w-3.5 text-orange-400" />
                <span>Rappels reçus en Wi-Fi</span>
              </div>
              {alerts.length === 0 ? (
                <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-400">
                  En attente des prochains rappels ou minuteurs envoyés par le parent.
                </p>
              ) : (
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {alerts.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-xl border border-slate-800 bg-slate-950 p-2.5 space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white">{a.title}</span>
                        <span className="text-[10px] text-slate-500 tabular-nums">
                          {a.sentAt.slice(11, 16)}
                        </span>
                      </div>
                      {a.body && <p className="text-[11px] text-slate-300">{a.body}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
