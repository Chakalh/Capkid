import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Bluetooth,
  ChevronDown,
  Cloud,
  Copy,
  Fingerprint,
  Loader2,
  Moon,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { PWAInstallButton } from '../../components/PWAInstallButton';
import { BleManagerService } from '../../services/BleManagerService';
import {
  DeviceDiscoveryService,
  type NetworkConnectionStatus,
  type WifiProbeResult,
} from '../../services/DeviceDiscoveryService';
import {
  WebAuthnBiometricService,
  type BiometricCapability,
} from '../../services/WebAuthnBiometricService';
import { useCapKidStore } from '../../store/useCapKidStore';
import type {
  BleUuidConfig,
  FamilyMode,
  SchoolZone,
  WatchPlatform,
  WatchPrivacyLevel,
} from '../../types/capkid';

const DEVICE_PRESETS: Array<{ label: string; type: string; platform: WatchPlatform }> = [
  { label: '⌚ Apple Watch (watchOS)', type: 'Apple Watch', platform: 'watchOS' },
  { label: '⌚ Samsung Galaxy Watch (Wear OS)', type: 'Galaxy Watch', platform: 'Wear OS' },
  { label: '⌚ Montre Garmin (Connect IQ SDK)', type: 'Garmin Connect IQ', platform: 'Garmin' },
  { label: '⌚ Fitbit / Pixel Watch (Companion SDK)', type: 'Fitbit / Pixel Watch', platform: 'Fitbit / Pixel Watch' },
  { label: '🧒 Montre Enfant 4G/GPS', type: 'Montre Enfant 4G/GPS', platform: 'Montre Enfant 4G/GPS' },
  { label: '⏱ Minuteur CapKid BLE (XIAO nRF52840)', type: 'Minuteur Motorisé XIAO nRF52840', platform: 'BLE CapKid' },
  { label: '📡 Appareil CapKid Wi-Fi (IP / mDNS)', type: 'Module Wi-Fi CapKid', platform: 'Wi-Fi CapKid' },
];

export const ParentSettingsTab: React.FC = () => {
  const parents = useCapKidStore((s) => s.parents);
  const kids = useCapKidStore((s) => s.kids);
  const devices = useCapKidStore((s) => s.devices);
  const settings = useCapKidStore((s) => s.settings);
  const bleUuids = useCapKidStore((s) => s.bleUuids);
  const cloudSyncStatus = useCapKidStore((s) => s.cloudSyncStatus);
  const pushPermission = useCapKidStore((s) => s.pushPermission);

  const toggleTheme = useCapKidStore((s) => s.toggleTheme);
  const addPairedDevice = useCapKidStore((s) => s.addPairedDevice);
  const discoverAndPairBluetoothDevice = useCapKidStore((s) => s.discoverAndPairBluetoothDevice);
  const pairWifiDevice = useCapKidStore((s) => s.pairWifiDevice);
  const updateDeviceSdk = useCapKidStore((s) => s.updateDeviceSdk);
  const toggleDeviceConnection = useCapKidStore((s) => s.toggleDeviceConnection);
  const removePairedDevice = useCapKidStore((s) => s.removePairedDevice);
  const updateBleUuids = useCapKidStore((s) => s.updateBleUuids);
  const resetBleUuids = useCapKidStore((s) => s.resetBleUuids);
  const createKidAccount = useCapKidStore((s) => s.createKidAccount);
  const updateKidPin = useCapKidStore((s) => s.updateKidPin);
  const updateParentPin = useCapKidStore((s) => s.updateParentPin);
  const toggleParentBiometric = useCapKidStore((s) => s.toggleParentBiometric);
  const enrollParentBiometric = useCapKidStore((s) => s.enrollParentBiometric);
  const unlinkParentBiometric = useCapKidStore((s) => s.unlinkParentBiometric);
  const setWatchPrivacy = useCapKidStore((s) => s.setWatchPrivacy);
  const setSchoolZone = useCapKidStore((s) => s.setSchoolZone);
  const setFamilyMode = useCapKidStore((s) => s.setFamilyMode);
  const setFamilyId = useCapKidStore((s) => s.setFamilyId);
  const connectCloudSync = useCapKidStore((s) => s.connectCloudSync);
  const enableBackgroundPush = useCapKidStore((s) => s.enableBackgroundPush);
  const showToast = useCapKidStore((s) => s.showToast);

  const [selectedPresetIdx, setSelectedPresetIdx] = useState(0);
  const [newDeviceName, setNewDeviceName] = useState('');
  const [editingSdkDeviceId, setEditingSdkDeviceId] = useState<string | null>(null);
  const [sdkAppIdDraft, setSdkAppIdDraft] = useState('');

  const [bleSupport, setBleSupport] = useState<{ supported: boolean; available: boolean; reason?: string }>({
    supported: BleManagerService.isWebBluetoothAvailable(),
    available: BleManagerService.isWebBluetoothAvailable(),
  });
  const [bleScanning, setBleScanning] = useState(false);
  const [bleScanFeedback, setBleScanFeedback] = useState<string | null>(null);

  const [wifiStatus, setWifiStatus] = useState<NetworkConnectionStatus>(() =>
    DeviceDiscoveryService.getNetworkConnectionStatus(),
  );
  const [wifiHostInput, setWifiHostInput] = useState('');
  const [wifiDeviceNameInput, setWifiDeviceNameInput] = useState('');
  const [wifiScanning, setWifiScanning] = useState(false);
  const [wifiResults, setWifiResults] = useState<WifiProbeResult[]>([]);

  const [uuidDrafts, setUuidDrafts] = useState<BleUuidConfig>(bleUuids);
  const [familyIdDraft, setFamilyIdDraft] = useState(settings.familyId);

  useEffect(() => {
    setFamilyIdDraft(settings.familyId);
  }, [settings.familyId]);

  const [newKidName, setNewKidName] = useState('');
  const [newKidPin, setNewKidPin] = useState('');
  const [newKidAvatar, setNewKidAvatar] = useState('🧒');

  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [pinDraft, setPinDraft] = useState('');
  const [bioCapability, setBioCapability] = useState<BiometricCapability | null>(null);
  const [bioEnrollingRole, setBioEnrollingRole] = useState<'maman' | 'papa' | null>(null);

  useEffect(() => {
    let active = true;
    void BleManagerService.checkBluetoothAvailability().then((info) => {
      if (active) setBleSupport(info);
    });
    void WebAuthnBiometricService.checkCapability().then((cap) => {
      if (active) setBioCapability(cap);
    });
    const refreshNet = () => {
      if (active) setWifiStatus(DeviceDiscoveryService.getNetworkConnectionStatus());
    };
    window.addEventListener('online', refreshNet);
    window.addEventListener('offline', refreshNet);
    return () => {
      active = false;
      window.removeEventListener('online', refreshNet);
      window.removeEventListener('offline', refreshNet);
    };
  }, []);

  const handleBluetoothScan = async (mode: 'capkid' | 'all') => {
    setBleScanning(true);
    setBleScanFeedback(null);
    try {
      const res = await discoverAndPairBluetoothDevice(mode);
      setBleScanFeedback(res.message);
    } finally {
      setBleScanning(false);
    }
  };

  const handleWifiScan = async () => {
    setWifiScanning(true);
    setWifiStatus(DeviceDiscoveryService.getNetworkConnectionStatus());
    try {
      const results = await DeviceDiscoveryService.scanLocalWifiTargets(wifiHostInput);
      setWifiResults(results);
    } finally {
      setWifiScanning(false);
    }
  };

  const handleAddDevice = () => {
    const preset = DEVICE_PRESETS[selectedPresetIdx];
    addPairedDevice(newDeviceName || preset.type, preset.type, preset.platform);
    setNewDeviceName('');
  };

  const handleCreateKid = () => {
    if (createKidAccount(newKidName, newKidPin, newKidAvatar)) {
      setNewKidName('');
      setNewKidPin('');
    }
  };

  const handleCopyCode = async (content: string, label: string) => {
    try {
      await navigator.clipboard.writeText(content);
      showToast(`${label} copié dans le presse-papiers`);
    } catch {
      showToast(`Aperçu ${label} prêt dans Architecture & Tests`);
    }
  };

  return (
    <div className="space-y-2.5">
      {/* Accordion 1: Device Discovery (Bluetooth & Wi-Fi) + Watch SDK + BLE UUID Firmware Alignment */}
      <details
        open
        className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      >
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100">
          <span>📡 1. Appareils (Recherche Bluetooth &amp; Wi-Fi)</span>
          <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
          {/* Interactive Bluetooth & Wi-Fi Scanner */}
          <div className="grid grid-cols-1 gap-2.5">
            {/* Bluetooth BLE Discovery Card */}
            <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-sky-950 dark:text-sky-200">
                  <Bluetooth className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
                  <span>Recherche Bluetooth (BLE)</span>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    bleSupport.supported && bleSupport.available
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                      : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {bleSupport.supported && bleSupport.available
                    ? 'BLE prêt'
                    : bleSupport.supported
                      ? 'BLE inactif'
                      : 'Chrome requis'}
                </span>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Scannez les appareils Bluetooth à proximité (minuteur XIAO, bracelet, montre connectée).
              </p>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={bleScanning}
                  onClick={() => void handleBluetoothScan('all')}
                  className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 px-3 text-xs font-bold text-white whitespace-nowrap"
                >
                  {bleScanning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  <span>Scanner tous appareils BLE</span>
                </button>
                <button
                  type="button"
                  disabled={bleScanning}
                  onClick={() => void handleBluetoothScan('capkid')}
                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-900 hover:bg-sky-50 dark:hover:bg-slate-800 disabled:opacity-60 px-3 text-xs font-bold text-sky-800 dark:text-sky-300 whitespace-nowrap"
                >
                  <Bluetooth className="h-3.5 w-3.5" />
                  <span>CapKid uniquement</span>
                </button>
              </div>

              {(bleScanFeedback || bleSupport.reason) && (
                <div className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-sky-200/80 dark:border-sky-900/50 px-2.5 py-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                  {bleScanFeedback || bleSupport.reason}
                </div>
              )}
            </div>

            {/* Wi-Fi / LAN Discovery Card */}
            <div className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/70 dark:bg-teal-950/30 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-teal-950 dark:text-teal-200">
                  <Wifi className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>Recherche Wi-Fi / Réseau local</span>
                </div>
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    wifiStatus.online
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                      : 'bg-red-100 dark:bg-red-950/60 text-red-700 dark:text-red-300'
                  }`}
                >
                  {wifiStatus.online ? `Réseau : ${wifiStatus.type}` : 'Hors-ligne'}
                </span>
              </div>

              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Détectez un appareil Wi-Fi CapKid ou montre sur votre box (mDNS <span className="font-mono">.local</span>, SoftAP <span className="font-mono">192.168.4.1</span> ou IP).
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={wifiHostInput}
                  onChange={(e) => setWifiHostInput(e.target.value)}
                  placeholder="IP ou nom (ex. 192.168.1.45)"
                  className="min-h-[38px] rounded-xl border border-teal-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-[11px] text-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={wifiDeviceNameInput}
                  onChange={(e) => setWifiDeviceNameInput(e.target.value)}
                  placeholder="Nom (ex. Minuteur Salon)"
                  className="min-h-[38px] rounded-xl border border-teal-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={wifiScanning}
                  onClick={() => void handleWifiScan()}
                  className="flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 px-3 text-xs font-bold text-white whitespace-nowrap"
                >
                  {wifiScanning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Radar className="h-3.5 w-3.5" />
                  )}
                  <span>Rechercher en Wi-Fi</span>
                </button>
                {wifiHostInput.trim() && (
                  <button
                    type="button"
                    onClick={() => {
                      pairWifiDevice(wifiDeviceNameInput, wifiHostInput);
                      setWifiHostInput('');
                      setWifiDeviceNameInput('');
                    }}
                    className="flex min-h-[38px] items-center gap-1 rounded-xl border border-teal-300 dark:border-teal-800 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-teal-800 dark:text-teal-300 whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Associer IP</span>
                  </button>
                )}
              </div>

              {wifiResults.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  {wifiResults.map((res) => (
                    <div
                      key={res.id + res.target}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-2.5 py-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-900 dark:text-slate-100 truncate">
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              res.status === 'reachable'
                                ? 'bg-emerald-500'
                                : res.status === 'blocked_https'
                                  ? 'bg-amber-500'
                                  : 'bg-slate-400'
                            }`}
                          />
                          <span className="truncate">{res.label}</span>
                          <span className="font-mono text-[10px] text-slate-500">({res.target})</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {res.detail}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          pairWifiDevice(
                            wifiDeviceNameInput.trim() || res.detectedName || res.label,
                            res.target,
                            res.detectedPlatform ?? 'Wi-Fi CapKid',
                          )
                        }
                        className="shrink-0 rounded-lg bg-teal-700 hover:bg-teal-800 px-2.5 py-1.5 text-[10.5px] font-bold text-white"
                      >
                        Associer
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            {devices.map((d) => {
              const isEditingSdk = editingSdkDeviceId === d.id;
              return (
                <div
                  key={d.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-2.5 py-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {d.name}
                      </div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                        {d.transport ?? (d.platform === 'Wi-Fi CapKid' ? 'Wi-Fi' : 'BLE')} · {d.platform} ·{' '}
                        {d.addressOrEndpoint ? `${d.addressOrEndpoint} · ` : ''}
                        {d.batteryPct}%
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {d.sdkConfig && d.platform !== 'BLE CapKid' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSdkDeviceId(isEditingSdk ? null : d.id);
                            setSdkAppIdDraft(d.sdkConfig?.appId ?? '');
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-700 dark:text-slate-200"
                        >
                          SDK
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleDeviceConnection(d.id)}
                        className={`flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[10.5px] font-bold ${
                          d.connected
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {d.connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                        <span>{d.connected ? 'Actif' : 'Hors ligne'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removePairedDevice(d.id)}
                        aria-label={`Dissocier ${d.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditingSdk && d.sdkConfig && (
                    <div className="border-t border-slate-200 dark:border-slate-700 pt-2 space-y-1.5">
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        Transport : <span className="font-mono">{d.sdkConfig.transport}</span>
                      </div>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={sdkAppIdDraft}
                          onChange={(e) => setSdkAppIdDraft(e.target.value)}
                          placeholder="App ID / Bundle / Connect IQ UUID"
                          className="flex-1 min-h-[34px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            updateDeviceSdk(d.id, { ...d.sdkConfig!, appId: sdkAppIdDraft.trim() || d.sdkConfig!.appId });
                            setEditingSdkDeviceId(null);
                          }}
                          className="rounded-lg bg-teal-700 px-2.5 text-[11px] font-bold text-white"
                        >
                          OK
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-2.5">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Associer une montre (SDK dédié) ou équipement CapKid
            </label>
            <select
              value={selectedPresetIdx}
              onChange={(e) => setSelectedPresetIdx(Number(e.target.value))}
              className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              {DEVICE_PRESETS.map((p, idx) => (
                <option key={p.label} value={idx}>
                  {p.label}
                </option>
              ))}
            </select>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newDeviceName}
                onChange={(e) => setNewDeviceName(e.target.value)}
                placeholder="Nom (ex. Fitbit Versa)"
                className="flex-1 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleAddDevice}
                className="flex min-h-[40px] items-center gap-1 rounded-xl bg-teal-700 hover:bg-teal-800 px-3 text-xs font-bold text-white whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Ajouter</span>
              </button>
            </div>
          </div>

          {/* Firmware BLE UUID Alignment */}
          <div className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                Alignement UUID BLE (Firmware nRF52840)
              </span>
              <button
                type="button"
                onClick={() => {
                  resetBleUuids();
                  setUuidDrafts(useCapKidStore.getState().bleUuids);
                }}
                className="text-[10.5px] font-semibold text-slate-500 hover:text-orange-600"
              >
                Réinitialiser
              </button>
            </div>

            <div className="space-y-1.5">
              {(
                [
                  { key: 'timerService', label: 'Service Minuteur' },
                  { key: 'timerSetSeconds', label: 'TIMER_SET_SECONDS' },
                  { key: 'timerControl', label: 'TIMER_CONTROL' },
                  { key: 'telemetry', label: 'TELEMETRY (INA219)' },
                  { key: 'buzzerControl', label: 'BUZZER_CONTROL (Piézo)' },
                  { key: 'braceletService', label: 'Service Bracelet' },
                  { key: 'hapticTrigger', label: 'HAPTIC_TRIGGER' },
                  { key: 'buttonAck', label: 'BUTTON_ACK (KRS0611)' },
                ] as Array<{ key: keyof BleUuidConfig; label: string }>
              ).map((item) => (
                <div key={item.key} className="space-y-0.5">
                  <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {item.label}
                  </label>
                  <input
                    type="text"
                    value={uuidDrafts[item.key]}
                    onChange={(e) =>
                      setUuidDrafts((prev) => ({ ...prev, [item.key]: e.target.value }))
                    }
                    className="w-full min-h-[34px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono text-[10.5px] text-slate-900 dark:text-slate-100"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => updateBleUuids(uuidDrafts)}
                className="min-h-[36px] rounded-lg bg-orange-600 hover:bg-orange-700 px-3 text-[11px] font-bold text-white"
              >
                Enregistrer UUIDs
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCopyCode(
                    BleManagerService.generateDartBleUuidsFile(bleUuids),
                    'ble_uuids.dart',
                  )
                }
                className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-[11px] font-semibold"
              >
                <Copy className="h-3 w-3" />
                <span>ble_uuids.dart</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void handleCopyCode(
                    BleManagerService.generateFirmwareHeaderFile(bleUuids),
                    'capkid_ble_uuids.h',
                  )
                }
                className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-[11px] font-semibold"
              >
                <Copy className="h-3 w-3" />
                <span>.h Firmware</span>
              </button>
            </div>
          </div>
        </div>
      </details>

      {/* Accordion 2: General (Theme, Parent & Kid PINs) */}
      <details className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100">
          <span>⚙️ 2. Général (Compte, Affichage, Sécurité)</span>
          <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Affichage Clair / Sombre
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              className="flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-bold text-slate-800 dark:text-slate-100"
            >
              {settings.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{settings.theme === 'dark' ? 'Clair' : 'Sombre'}</span>
            </button>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Comptes parents (PIN, Biométrie appareil &amp; Blocage 5 essais)
              </div>
              {bioCapability && (
                <span
                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                    bioCapability.platformAuthenticatorAvailable && !bioCapability.inIframe
                      ? 'bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {bioCapability.platformAuthenticatorAvailable && !bioCapability.inIframe
                    ? 'Capteur détecté'
                    : bioCapability.inIframe
                      ? 'Ouvrir hors aperçu'
                      : 'Capteur indisponible'}
                </span>
              )}
            </div>
            {bioCapability?.reason && (
              <p className="text-[10.5px] text-amber-700 dark:text-amber-300">
                {bioCapability.reason}
              </p>
            )}
            {(['maman', 'papa'] as const).map((role) => {
              const p = parents[role];
              const isEditing = editingPinId === role;
              const isLinked = Boolean(p.webAuthnCredentialId);
              const isEnrolling = bioEnrollingRole === role;
              return (
                <div
                  key={role}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-2.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {p.avatar} {p.name} · PIN <span className="font-mono">{p.pin}</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void toggleParentBiometric(role)}
                        className={`rounded-lg px-2 py-1 text-[10.5px] font-bold ${
                          p.biometricEnabled && isLinked
                            ? 'bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-400'
                            : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {p.biometricEnabled ? 'Bio ON' : 'Bio OFF'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPinId(isEditing ? null : role);
                          setPinDraft(p.pin);
                        }}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[10.5px] font-semibold"
                      >
                        PIN
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-700/80 pt-2">
                    <span className="text-[10.5px] text-slate-600 dark:text-slate-300">
                      {isLinked
                        ? `✓ Relié : ${p.biometricDeviceLabel || 'Cet appareil'}`
                        : 'Empreinte / visage non relié à cet appareil'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isEnrolling}
                        onClick={() => {
                          setBioEnrollingRole(role);
                          void enrollParentBiometric(role).finally(() => setBioEnrollingRole(null));
                        }}
                        className="flex min-h-[30px] items-center gap-1 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:opacity-60 px-2.5 text-[10.5px] font-bold text-white"
                      >
                        {isEnrolling ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Fingerprint className="h-3 w-3" />
                        )}
                        <span>{isLinked ? 'Réassocier' : 'Relier cet appareil'}</span>
                      </button>
                      {isLinked && (
                        <button
                          type="button"
                          onClick={() => unlinkParentBiometric(role)}
                          className="min-h-[30px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-[10.5px] font-semibold text-slate-600 dark:text-slate-300"
                        >
                          Dissocier
                        </button>
                      )}
                    </div>
                  </div>
                  {isEditing && (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        maxLength={4}
                        value={pinDraft}
                        onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ''))}
                        placeholder="4 chiffres"
                        className="w-24 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (updateParentPin(role, pinDraft)) setEditingPinId(null);
                        }}
                        className="rounded-lg bg-orange-600 px-3 text-xs font-bold text-white"
                      >
                        Valider
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-2">
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Comptes enfants &amp; Codes PIN verrouillés
            </div>
            <div className="space-y-1.5">
              {kids.map((k) => {
                const isEditing = editingPinId === k.id;
                return (
                  <div
                    key={k.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {k.avatar} {k.name} · PIN <span className="font-mono">{k.pin}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPinId(isEditing ? null : k.id);
                          setPinDraft(k.pin);
                        }}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[10.5px] font-semibold"
                      >
                        Modifier PIN
                      </button>
                    </div>
                    {isEditing && (
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          maxLength={4}
                          value={pinDraft}
                          onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ''))}
                          placeholder="4 chiffres"
                          className="w-24 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (updateKidPin(k.id, pinDraft)) setEditingPinId(null);
                          }}
                          className="rounded-lg bg-sky-600 px-3 text-xs font-bold text-white"
                        >
                          Valider
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-[44px_1fr_64px_auto] gap-1.5 pt-1">
              <select
                value={newKidAvatar}
                onChange={(e) => setNewKidAvatar(e.target.value)}
                aria-label="Avatar enfant"
                className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center text-sm"
              >
                <option value="🧒">🧒</option>
                <option value="👧">👧</option>
                <option value="👦">👦</option>
                <option value="🦊">🦊</option>
              </select>
              <input
                type="text"
                value={newKidName}
                onChange={(e) => setNewKidName(e.target.value)}
                placeholder="Prénom"
                className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-medium"
              />
              <input
                type="text"
                maxLength={4}
                value={newKidPin}
                onChange={(e) => setNewKidPin(e.target.value.replace(/\D/g, ''))}
                placeholder="PIN"
                className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono text-xs text-center"
              />
              <button
                type="button"
                onClick={handleCreateKid}
                className="min-h-[40px] rounded-xl bg-sky-600 hover:bg-sky-700 px-3 text-xs font-bold text-white whitespace-nowrap"
              >
                Créer
              </button>
            </div>
          </div>
        </div>
      </details>

      {/* Accordion 3: Notifications & Push */}
      <details className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100">
          <span>🔔 3. Notifications &amp; Push Arrière-plan</span>
          <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Confidentialité des notifications relayées sur la montre connectée
            </label>
            <select
              value={settings.watchPrivacy}
              onChange={(e) => setWatchPrivacy(e.target.value as WatchPrivacyLevel)}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              <option value="complet">Complet (titre + heure + détails)</option>
              <option value="discret">Discret (titre uniquement)</option>
              <option value="prive">Privé (« Rappel CapKid au poignet »)</option>
            </select>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Push serveur + Service Worker (app fermée)
              </span>
              <span className="font-mono font-bold text-teal-700 dark:text-teal-400">
                {pushPermission}
              </span>
            </div>
            <button
              type="button"
              onClick={() => void enableBackgroundPush()}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 px-3 text-xs font-bold text-white"
            >
              <BellRing className="h-3.5 w-3.5" />
              <span>Activer notifications Push arrière-plan</span>
            </button>
          </div>
        </div>
      </details>

      {/* Accordion 4: School Holidays */}
      <details className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100">
          <span>🏖️ 4. Vacances scolaires</span>
          <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Zone académique pour le planning
          </label>
          <select
            value={settings.schoolZone}
            onChange={(e) => setSchoolZone(e.target.value as SchoolZone)}
            className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
          >
            <option value="Zone A">Zone A</option>
            <option value="Zone B">Zone B (Strasbourg / Nancy-Metz / Aix...)</option>
            <option value="Zone C">Zone C</option>
          </select>
        </div>
      </details>

      {/* Accordion 5: Planning, Custody & Firestore Cloud Sync */}
      <details className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100">
          <span>📅 5. Planning, Garde &amp; Synchro Cloud</span>
          <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Organisation familiale
            </label>
            <select
              value={settings.familyMode}
              onChange={(e) => setFamilyMode(e.target.value as FamilyMode)}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
            >
              <option value="together">🏡 Foyer commun (Parents non séparés)</option>
              <option value="alternating">🔄 Garde alternée (Définir parent de garde)</option>
            </select>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                <Cloud className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                <span>Cloud Firestore + IndexedDB</span>
              </span>
              <span
                className={`font-mono font-bold ${
                  cloudSyncStatus === 'synced'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {cloudSyncStatus === 'synced' ? 'Synchronisé' : cloudSyncStatus === 'syncing' ? 'Synchro...' : 'Hors-ligne'}
              </span>
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={familyIdDraft}
                onChange={(e) => setFamilyIdDraft(e.target.value)}
                placeholder="ID Foyer (partagé Maman/Papa)"
                className="flex-1 min-h-[38px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={() => void setFamilyId(familyIdDraft)}
                className="flex min-h-[38px] items-center gap-1 rounded-xl bg-teal-700 hover:bg-teal-800 px-3 text-xs font-bold text-white whitespace-nowrap"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Sync</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => void connectCloudSync()}
              className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-600"
            >
              Forcer la synchronisation Firestore (après connexion Google/Apple)
            </button>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                Application installable (PWA)
              </div>
              <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                Icône écran d’accueil &amp; mode hors-ligne
              </div>
            </div>
            <PWAInstallButton compact />
          </div>
        </div>
      </details>
    </div>
  );
};
