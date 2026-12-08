import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  BellRing,
  Bluetooth,
  Check,
  ChevronDown,
  Cloud,
  Copy,
  Cpu,
  Download,
  Fingerprint,
  History,
  Loader2,
  LogOut,
  Moon,
  Plus,
  QrCode,
  Radar,
  RefreshCw,
  ShieldCheck,
  Sun,
  Trash2,
  Watch,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { PWAInstallButton } from '../../components/PWAInstallButton';
import { BleManagerService } from '../../services/BleManagerService';
import {
  DeviceDiscoveryService,
  type NetworkConnectionStatus,
  type WatchWifiFilter,
  type WifiScanSummary,
} from '../../services/DeviceDiscoveryService';
import {
  SecureVaultService,
  type ActiveSessionInfo,
  type ServerAuditEntry,
} from '../../services/SecureVaultService';
import {
  WatchPairingService,
  type WatchPairingSessionInfo,
} from '../../services/WatchPairingService';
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
  { label: '⌚ Apple Watch', type: 'Apple Watch', platform: 'watchOS' },
  { label: '⌚ Samsung Galaxy Watch', type: 'Samsung Galaxy Watch', platform: 'Wear OS' },
  { label: '⌚ Montre Garmin', type: 'Montre Garmin', platform: 'Garmin' },
  { label: '⌚ Fitbit / Google Pixel Watch', type: 'Fitbit / Pixel Watch', platform: 'Fitbit / Pixel Watch' },
  { label: '🧒 Montre Enfant 4G / GPS', type: 'Montre Enfant 4G/GPS', platform: 'Montre Enfant 4G/GPS' },
  { label: '⏱ Minuteur CapKid', type: 'Minuteur CapKid', platform: 'BLE CapKid' },
  { label: '🎗️ Bracelet CapKid', type: 'Bracelet CapKid', platform: 'BLE CapKid' },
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
  const revokeRemoteSessions = useCapKidStore((s) => s.revokeRemoteSessions);
  const exportRgpdData = useCapKidStore((s) => s.exportRgpdData);
  const eraseAllUserData = useCapKidStore((s) => s.eraseAllUserData);
  const setParentTab = useCapKidStore((s) => s.setParentTab);
  const setSelectedDocKidId = useCapKidStore((s) => s.setSelectedDocKidId);
  const showToast = useCapKidStore((s) => s.showToast);

  const [selectedPresetIdx, setSelectedPresetIdx] = useState(0);
  const [newDeviceName, setNewDeviceName] = useState('');
  const [editingSdkDeviceId, setEditingSdkDeviceId] = useState<string | null>(null);
  const [sdkAppIdDraft, setSdkAppIdDraft] = useState('');

  const [discoveryChannel, setDiscoveryChannel] = useState<'bluetooth' | 'wifi'>('bluetooth');

  const [bleSupport, setBleSupport] = useState<{ supported: boolean; available: boolean; reason?: string }>({
    supported: BleManagerService.isWebBluetoothAvailable(),
    available: BleManagerService.isWebBluetoothAvailable(),
  });
  const [bleScanning, setBleScanning] = useState(false);
  const [bleScanFeedback, setBleScanFeedback] = useState<string | null>(null);

  const [wifiStatus, setWifiStatus] = useState<NetworkConnectionStatus>(() =>
    DeviceDiscoveryService.getNetworkConnectionStatus(),
  );
  const [watchWifiFilter, setWatchWifiFilter] = useState<WatchWifiFilter>('all');
  const [wifiHostInput, setWifiHostInput] = useState('');
  const [wifiDeviceNameInput, setWifiDeviceNameInput] = useState('');
  const [wifiScanning, setWifiScanning] = useState(false);
  const [wifiProgress, setWifiProgress] = useState<{ checked: number; total: number } | null>(null);
  const [wifiScanSummary, setWifiScanSummary] = useState<WifiScanSummary | null>(null);

  const [pairingSession, setPairingSession] = useState<WatchPairingSessionInfo | null>(null);
  const [pairingQrUrl, setPairingQrUrl] = useState<string>('');
  const [pairingCreating, setPairingCreating] = useState(false);
  const [pairingError, setPairingError] = useState<string | null>(null);
  const [pairingLinkCopied, setPairingLinkCopied] = useState(false);

  const [uuidDrafts, setUuidDrafts] = useState<BleUuidConfig>(bleUuids);
  const [familyIdDraft, setFamilyIdDraft] = useState(settings.familyId);

  useEffect(() => {
    setFamilyIdDraft(settings.familyId);
  }, [settings.familyId]);

  useEffect(() => {
    setUuidDrafts(bleUuids);
  }, [bleUuids]);

  const [newKidName, setNewKidName] = useState('');
  const [newKidPin, setNewKidPin] = useState('');
  const [newKidAvatar, setNewKidAvatar] = useState('🧒');

  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [pinDraft, setPinDraft] = useState('');
  const [bioCapability, setBioCapability] = useState<BiometricCapability | null>(null);
  const [bioEnrollingRole, setBioEnrollingRole] = useState<'maman' | 'papa' | null>(null);

  const [activeSessions, setActiveSessions] = useState<ActiveSessionInfo[]>([]);
  const [auditLogs, setAuditLogs] = useState<ServerAuditEntry[]>([]);
  const [securityLoading, setSecurityLoading] = useState(false);
  const [confirmRgpdErase, setConfirmRgpdErase] = useState(false);
  const [rgpdBusy, setRgpdBusy] = useState(false);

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

  useEffect(() => {
    if (!pairingSession?.pairingUrl) {
      setPairingQrUrl('');
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(pairingSession.pairingUrl, {
      width: 156,
      margin: 1,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setPairingQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPairingQrUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [pairingSession?.pairingUrl]);

  useEffect(() => {
    if (!pairingSession?.code) return;
    let active = true;
    const interval = setInterval(() => {
      void WatchPairingService.pollPairingStatus(pairingSession.code).then((res) => {
        if (!active || !res.ok) return;
        if (res.status.status === 'paired' && res.status.watchName && res.status.platform) {
          addPairedDevice(
            res.status.watchName,
            `Montre connectée Wi-Fi (${res.status.platform})`,
            res.status.platform,
            {
              transport: 'Wi-Fi',
              addressOrEndpoint: `relay:${pairingSession.code}`,
              batteryPct: res.status.batteryPct ?? 90,
            },
          );
          setPairingSession(null);
          showToast(`${res.status.watchName} connectée en Wi-Fi`);
        }
      });
    }, 2000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [pairingSession?.code, addPairedDevice, showToast]);

  const handleBluetoothScan = async () => {
    setBleScanning(true);
    setBleScanFeedback(null);
    try {
      const res = await discoverAndPairBluetoothDevice('capkid');
      setBleScanFeedback(res.message);
    } finally {
      setBleScanning(false);
    }
  };

  const handleWifiScan = async () => {
    setWifiScanning(true);
    setWifiProgress(null);
    setWifiStatus(DeviceDiscoveryService.getNetworkConnectionStatus());
    try {
      const summary = await DeviceDiscoveryService.scanWifiWatchesDetailed({
        filter: watchWifiFilter,
        customTarget: wifiHostInput,
        customPlatform: watchWifiFilter === 'all' ? undefined : watchWifiFilter,
        onProgress: (checked, total) => setWifiProgress({ checked, total }),
      });
      setWifiScanSummary(summary);
    } finally {
      setWifiScanning(false);
    }
  };

  const handleCreateWatchQr = async () => {
    setPairingCreating(true);
    setPairingError(null);
    const res = await WatchPairingService.createPairingSession(
      settings.familyId,
      watchWifiFilter === 'all' ? undefined : watchWifiFilter,
      wifiDeviceNameInput.trim() || undefined,
    );
    setPairingCreating(false);
    if (!res.ok) {
      setPairingError(res.error);
      return;
    }
    setPairingSession(res.session);
  };

  const handleBridgePhoneWatch = async () => {
    await enableBackgroundPush();
    const chosenPlatform: WatchPlatform =
      watchWifiFilter === 'all' ? 'Wear OS' : watchWifiFilter;
    const defaultLabel =
      chosenPlatform === 'watchOS'
        ? 'Apple Watch (via iPhone)'
        : chosenPlatform === 'Garmin'
          ? 'Garmin (via Connect)'
          : chosenPlatform === 'Fitbit / Pixel Watch'
            ? 'Fitbit / Pixel Watch'
            : chosenPlatform === 'Montre Enfant 4G/GPS'
              ? 'Montre Enfant 4G'
              : 'Galaxy Watch / Wear OS';
    const watchName = wifiDeviceNameInput.trim() || defaultLabel;
    addPairedDevice(watchName, `Montre connectée (${chosenPlatform})`, chosenPlatform, {
      transport: 'Wi-Fi',
      addressOrEndpoint: 'phone-notification-bridge',
    });
    setWifiDeviceNameInput('');
    showToast(`${watchName} reliée aux notifications`);
  };

  const handleAddDevice = () => {
    const preset = DEVICE_PRESETS[selectedPresetIdx];
    addPairedDevice(newDeviceName || preset.type, preset.type, preset.platform);
    setNewDeviceName('');
  };

  const handleCreateKid = async () => {
    if (await createKidAccount(newKidName, newKidPin, newKidAvatar)) {
      setNewKidName('');
      setNewKidPin('');
    }
  };

  const refreshSecurityPanel = async () => {
    setSecurityLoading(true);
    try {
      const [sessions, logs] = await Promise.all([
        SecureVaultService.listActiveSessions(settings.familyId),
        SecureVaultService.fetchAuditLogs(settings.familyId),
      ]);
      setActiveSessions(sessions);
      setAuditLogs(logs);
    } finally {
      setSecurityLoading(false);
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
      {/* Accordion 1: Consumer-friendly Device & Watch Management */}
      <details
        open
        className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      >
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-bold text-slate-900 dark:text-slate-100">
          <span>1. Appareils &amp; Montres connectées</span>
          <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-5">
          {/* Segmented Discovery Switcher */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setDiscoveryChannel('bluetooth')}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                  discoveryChannel === 'bluetooth'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Bluetooth className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>Bluetooth · CapKid</span>
              </button>
              <button
                type="button"
                onClick={() => setDiscoveryChannel('wifi')}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                  discoveryChannel === 'wifi'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Watch className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                <span>Wi-Fi · Montres</span>
              </button>
            </div>

            {discoveryChannel === 'bluetooth' ? (
              <div className="space-y-3.5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
                    <Bluetooth className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Appareils CapKid uniquement
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span
                        className={
                          bleSupport.supported && bleSupport.available
                            ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                            : 'font-semibold text-amber-700 dark:text-amber-400'
                        }
                      >
                        {bleSupport.supported && bleSupport.available
                          ? 'Bluetooth prêt'
                          : bleSupport.supported
                            ? 'Bluetooth désactivé'
                            : 'Ouvrir dans Chrome pour connecter'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Minuteur et bracelet de votre enfant</span>
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-slate-800 border-y border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5 py-2.5">
                    <Cpu className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        Minuteur CapKid
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Décompte visuel et sonnerie
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 py-2.5">
                    <Radar className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        Bracelet CapKid
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        Vibrations douces et rappels au poignet
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={bleScanning}
                  onClick={() => void handleBluetoothScan()}
                  className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 px-4 text-xs font-bold text-white transition-colors active:scale-[0.99] whitespace-nowrap"
                >
                  {bleScanning ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Bluetooth className="h-4 w-4" />
                  )}
                  <span>
                    {bleScanning
                      ? 'Recherche en cours…'
                      : 'Rechercher un appareil CapKid'}
                  </span>
                </button>

                {(bleScanFeedback || bleSupport.reason) && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {bleScanFeedback || bleSupport.reason}
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400">
                    <Watch className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      Montres connectées en Wi-Fi
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span
                        className={
                          wifiStatus.online
                            ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                            : 'font-semibold text-red-600 dark:text-red-400'
                        }
                      >
                        {wifiStatus.online ? 'Wi-Fi actif' : 'Hors-ligne'}
                      </span>
                      {wifiScanSummary?.subnetInfo.subnetPrefix && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            {wifiScanSummary.subnetInfo.subnetPrefix}.x
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>Toutes marques</span>
                    </div>
                  </div>
                </div>

                {/* Watch Brand Selector */}
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'Toutes' },
                      { id: 'watchOS', label: 'Apple Watch' },
                      { id: 'Wear OS', label: 'Galaxy / Wear' },
                      { id: 'Garmin', label: 'Garmin' },
                      { id: 'Fitbit / Pixel Watch', label: 'Fitbit / Pixel' },
                      { id: 'Montre Enfant 4G/GPS', label: 'Enfant 4G' },
                    ] as Array<{ id: WatchWifiFilter; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWatchWifiFilter(opt.id)}
                      className={`min-h-[38px] rounded-lg px-2 text-[11px] font-semibold transition-colors whitespace-nowrap truncate ${
                        watchWifiFilter === opt.id
                          ? 'bg-slate-900 dark:bg-teal-600 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Primary effective Wi-Fi watch connection: QR Code / 6-char pairing */}
                <div className="rounded-xl border border-teal-200 dark:border-teal-900/70 bg-teal-50/60 dark:bg-teal-950/30 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Associer une montre via QR Code / Code Wi-Fi
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Scannez depuis le navigateur de la montre ou un autre appareil sur le Wi-Fi.
                      </p>
                    </div>
                  </div>

                  {!pairingSession ? (
                    <button
                      type="button"
                      disabled={pairingCreating}
                      onClick={() => void handleCreateWatchQr()}
                      className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 px-4 text-xs font-bold text-white transition-colors"
                    >
                      {pairingCreating ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <QrCode className="h-4 w-4" />
                      )}
                      <span>
                        {pairingCreating
                          ? 'Création du code Wi-Fi…'
                          : 'Générer un QR Code & code Wi-Fi'}
                      </span>
                    </button>
                  ) : (
                    <div className="rounded-xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 p-3 space-y-2.5">
                      <div className="flex flex-col sm:flex-row items-center gap-3">
                        {pairingQrUrl && (
                          <img
                            src={pairingQrUrl}
                            alt="QR Code d'association montre Wi-Fi"
                            className="h-28 w-28 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1 text-center sm:text-left space-y-1.5">
                          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            Code d’association à saisir :
                          </div>
                          <div className="font-mono text-xl font-extrabold tracking-[0.22em] text-teal-700 dark:text-teal-400">
                            {pairingSession.code}
                          </div>
                          <div className="flex items-center justify-center sm:justify-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>En attente de connexion de la montre…</span>
                          </div>
                          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard
                                  ?.writeText(pairingSession.pairingUrl)
                                  .then(() => {
                                    setPairingLinkCopied(true);
                                    setTimeout(() => setPairingLinkCopied(false), 1800);
                                  });
                              }}
                              className="flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                            >
                              {pairingLinkCopied ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{pairingLinkCopied ? 'Lien copié' : 'Copier le lien'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setPairingSession(null)}
                              className="min-h-[32px] rounded-lg px-2.5 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                            >
                              Annuler
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {pairingError && (
                    <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      {pairingError}
                    </p>
                  )}
                </div>

                {/* Local LAN IP Scan */}
                <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={wifiDeviceNameInput}
                      onChange={(e) => setWifiDeviceNameInput(e.target.value)}
                      placeholder="Nom (ex. Montre de Papa)"
                      className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={wifiHostInput}
                      onChange={(e) => setWifiHostInput(e.target.value)}
                      placeholder="IP locale (ex. 192.168.1.45)"
                      className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={wifiScanning}
                      onClick={() => void handleWifiScan()}
                      className="flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 px-3.5 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap"
                    >
                      {wifiScanning ? (
                        <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
                      ) : (
                        <Wifi className="h-4 w-4 text-teal-600" />
                      )}
                      <span>
                        {wifiScanning
                          ? wifiProgress
                            ? `Analyse Wi-Fi (${wifiProgress.checked}/${wifiProgress.total})…`
                            : 'Analyse du Wi-Fi local…'
                          : 'Scanner mon Wi-Fi local'}
                      </span>
                    </button>
                    {wifiHostInput.trim() && (
                      <button
                        type="button"
                        onClick={() => {
                          pairWifiDevice(
                            wifiDeviceNameInput,
                            wifiHostInput,
                            watchWifiFilter === 'all' ? undefined : watchWifiFilter,
                          );
                          setWifiHostInput('');
                          setWifiDeviceNameInput('');
                        }}
                        className="flex min-h-[42px] items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-teal-700 px-3.5 text-xs font-bold text-white whitespace-nowrap"
                      >
                        <Plus className="h-4 w-4" />
                        <span>Associer IP</span>
                      </button>
                    )}
                  </div>

                  {wifiScanSummary && (() => {
                    const reachable = wifiScanSummary.results.filter(
                      (r) => r.status === 'reachable',
                    );
                    return (
                      <div className="space-y-2 pt-1">
                        {reachable.length > 0 ? (
                          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 px-3">
                            {reachable.map((res) => (
                              <div
                                key={res.id + res.target}
                                className="flex items-center justify-between gap-2 py-2.5"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {res.label}
                                  </div>
                                  <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                                    Détectée sur le Wi-Fi · {res.latencyMs ?? 1} ms
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    pairWifiDevice(
                                      wifiDeviceNameInput.trim() || res.detectedName || res.label,
                                      res.target,
                                      res.detectedPlatform ??
                                        (watchWifiFilter === 'all' ? 'Wear OS' : watchWifiFilter),
                                    )
                                  }
                                  className="min-h-[38px] shrink-0 rounded-xl bg-teal-700 px-3 text-xs font-bold text-white"
                                >
                                  Associer
                                </button>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3">
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                              Aucune montre n’expose de serveur HTTP ouvert sur le Wi-Fi ({wifiScanSummary.probedCount} adresses vérifiées
                              {wifiScanSummary.mixedContentLimited
                                ? ' ; certaines IP locales HTTP sont bloquées par la sécurité HTTPS du navigateur'
                                : ''}
                              ). Utilisez le <strong>QR Code Wi-Fi</strong> ou le relais notifications ci-dessous.
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <button
                  type="button"
                  onClick={() => void handleBridgePhoneWatch()}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-orange-200 dark:border-orange-900/70 bg-orange-50 dark:bg-orange-950/30 hover:bg-orange-100 dark:hover:bg-orange-950/50 px-3 text-xs font-bold text-orange-800 dark:text-orange-300 transition-colors"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  <span>Montre déjà reliée à ce téléphone (activer notifications)</span>
                </button>
              </div>
            )}
          </div>

          {/* Paired Devices List */}
          <div className="space-y-1 border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Mes appareils associés
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {devices.filter((d) => d.connected).length} actif(s) / {devices.length}
              </span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {devices.map((d) => {
                const isCapKidBle = d.platform === 'BLE CapKid';
                const isWifiTransport = d.transport === 'Wi-Fi' || d.platform === 'Wi-Fi CapKid';
                const transportLabel = isCapKidBle
                  ? 'Bluetooth CapKid'
                  : isWifiTransport
                    ? 'Wi-Fi'
                    : d.platform;

                return (
                  <div key={d.id} className="flex items-center justify-between gap-2.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {isCapKidBle ? (
                          <Bluetooth className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                        ) : isWifiTransport ? (
                          <Wifi className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                        ) : (
                          <Watch className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {d.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {transportLabel} · Batterie {d.batteryPct}%
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleDeviceConnection(d.id)}
                        className={`flex min-h-[38px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold ${
                          d.connected
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {d.connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                        <span>{d.connected ? 'Actif' : 'En pause'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => removePairedDevice(d.id)}
                        aria-label={`Dissocier ${d.name}`}
                        className="flex h-[38px] w-[38px] items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Simple Manual Quick-Add */}
          <details className="border-t border-slate-200 dark:border-slate-800 pt-3">
            <summary className="cursor-pointer list-none text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline">
              + Ajouter une montre ou un appareil manuellement
            </summary>
            <div className="mt-2.5 space-y-2">
              <select
                value={selectedPresetIdx}
                onChange={(e) => setSelectedPresetIdx(Number(e.target.value))}
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                {DEVICE_PRESETS.map((p, idx) => (
                  <option key={p.label} value={idx}>
                    {p.label}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newDeviceName}
                  onChange={(e) => setNewDeviceName(e.target.value)}
                  placeholder="Nom (ex. Montre de Maman)"
                  className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddDevice}
                  className="flex min-h-[42px] items-center gap-1 rounded-xl bg-teal-700 hover:bg-teal-800 px-3.5 text-xs font-bold text-white whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Ajouter</span>
                </button>
              </div>
            </div>
          </details>

          {/* Collapsed Developer / Firmware Settings (hidden from everyday parents) */}
          <details className="border-t border-slate-100 dark:border-slate-800/80 pt-2.5">
            <summary className="cursor-pointer list-none text-[11px] font-medium text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300">
              Options techniques avancées (Développeur · UUID &amp; SDK)
            </summary>
            <div className="mt-3 space-y-3">
              {devices
                .filter((d) => d.sdkConfig && d.platform !== 'BLE CapKid')
                .map((d) => {
                  const isEditingSdk = editingSdkDeviceId === d.id;
                  return (
                    <div
                      key={`sdk_${d.id}`}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 truncate">
                          {d.name} ({d.platform})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSdkDeviceId(isEditingSdk ? null : d.id);
                            setSdkAppIdDraft(d.sdkConfig?.appId ?? '');
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[10px] font-bold text-slate-600 dark:text-slate-300"
                        >
                          {isEditingSdk ? 'Fermer' : 'App ID'}
                        </button>
                      </div>
                      {isEditingSdk && d.sdkConfig && (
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
                      )}
                    </div>
                  );
                })}

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                  Identifiants BLE (Firmware CapKid)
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
                    { key: 'telemetry', label: 'TELEMETRY' },
                    { key: 'buzzerControl', label: 'BUZZER_CONTROL' },
                    { key: 'braceletService', label: 'Service Bracelet' },
                    { key: 'hapticTrigger', label: 'HAPTIC_TRIGGER' },
                    { key: 'buttonAck', label: 'BUTTON_ACK' },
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
                  Enregistrer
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
          </details>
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
                      {p.avatar} {p.name} · PIN <span className="font-mono">••••</span>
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
                          setPinDraft('');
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
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={pinDraft}
                        onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ''))}
                        placeholder="Nouveau PIN"
                        className="w-28 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          void updateParentPin(role, pinDraft).then((ok) => {
                            if (ok) setEditingPinId(null);
                          });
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
              Comptes enfants &amp; Codes PIN chiffrés (PIN faibles interdits)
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
                        {k.avatar} {k.name} · PIN <span className="font-mono">••••</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedDocKidId(k.id);
                            setParentTab('docs');
                          }}
                          className="rounded-lg border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[10.5px] font-semibold text-teal-700 dark:text-teal-300"
                        >
                          Documents
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPinId(isEditing ? null : k.id);
                            setPinDraft('');
                          }}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[10.5px] font-semibold"
                        >
                          Modifier PIN
                        </button>
                      </div>
                    </div>
                    {isEditing && (
                      <div className="flex gap-1.5">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={pinDraft}
                          onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, ''))}
                          placeholder="Nouveau PIN"
                          className="w-28 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            void updateKidPin(k.id, pinDraft).then((ok) => {
                              if (ok) setEditingPinId(null);
                            });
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
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={newKidPin}
                onChange={(e) => setNewKidPin(e.target.value.replace(/\D/g, ''))}
                placeholder="PIN"
                className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono text-xs text-center"
              />
              <button
                type="button"
                onClick={() => void handleCreateKid()}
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

      {/* Accordion 6: Security Sessions, Redacted Audit Trail & RGPD */}
      <details
        onToggle={(e) => {
          if ((e.currentTarget as HTMLDetailsElement).open) {
            void refreshSecurityPanel();
          }
        }}
        className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
      >
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-bold text-slate-900 dark:text-slate-100">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span>6. Sessions, Journal d’audit &amp; RGPD</span>
          </span>
          <ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" />
        </summary>

        <div className="border-t border-slate-200 dark:border-slate-800 p-3.5 space-y-4">
          {/* Active Sessions & Remote Revocation */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Appareils connectés (Jetons révocables)
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  Jetons courts en mémoire · Refresh token dans le trousseau sécurisé
                </p>
              </div>
              <button
                type="button"
                disabled={securityLoading}
                onClick={() => void refreshSecurityPanel()}
                className="flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
              >
                {securityLoading ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                <span>Actualiser</span>
              </button>
            </div>

            {activeSessions.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Aucune session serveur active (connectez Google ou Apple pour activer la gestion multi-appareils).
              </p>
            ) : (
              <div className="space-y-1.5">
                {activeSessions.map((sess) => {
                  const isCurrent = sess.sessionId === SecureVaultService.getCurrentSessionId();
                  return (
                    <div
                      key={sess.sessionId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {sess.deviceLabel} {isCurrent ? '(Cet appareil)' : ''}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 font-mono">
                          Profil {sess.role} · {new Date(sess.lastUsedAt).toLocaleString('fr-FR')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void revokeRemoteSessions(sess.sessionId, false).then(() =>
                            refreshSecurityPanel(),
                          )
                        }
                        className="flex min-h-[32px] items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 px-2.5 text-[11px] font-bold text-red-600 dark:text-red-400 shrink-0"
                      >
                        <LogOut className="h-3 w-3" />
                        <span>Révoquer</span>
                      </button>
                    </div>
                  );
                })}
                <button
                  type="button"
                  onClick={() => void revokeRemoteSessions(undefined, true)}
                  className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-xs font-bold text-red-700 dark:text-red-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Déconnecter tous les appareils (perte / vol)</span>
                </button>
              </div>
            )}
          </div>

          {/* Redacted Security Audit Trail */}
          <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
              <History className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
              <span>Journal d’audit sécurité (sans jetons ni PIN)</span>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Aucun événement d’audit enregistré sur cette session serveur.
              </p>
            ) : (
              <div className="max-h-44 overflow-y-auto space-y-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2">
                {auditLogs.slice(0, 20).map((log) => (
                  <div
                    key={log.id}
                    className="flex items-center justify-between gap-2 text-[10.5px] font-mono border-b border-slate-200/60 dark:border-slate-800/60 pb-1 last:border-none"
                  >
                    <span className="truncate text-slate-800 dark:text-slate-200">
                      {log.eventType}
                    </span>
                    <span
                      className={`shrink-0 font-bold ${
                        log.outcome === 'ALLOW'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {log.outcome} · {new Date(log.timestamp).toLocaleTimeString('fr-FR')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* RGPD Export & Permanent Erasure */}
          <div className="border-t border-slate-200 dark:border-slate-800 pt-3 space-y-2">
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Conformité RGPD (Portabilité &amp; Droit à l’effacement)
            </div>
            <button
              type="button"
              disabled={rgpdBusy}
              onClick={() => {
                setRgpdBusy(true);
                void exportRgpdData().finally(() => setRgpdBusy(false));
              }}
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 text-xs font-bold text-teal-800 dark:text-teal-300"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Exporter mes données (JSON RGPD)</span>
            </button>

            {!confirmRgpdErase ? (
              <button
                type="button"
                onClick={() => setConfirmRgpdErase(true)}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 text-xs font-bold text-red-600 dark:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Supprimer définitivement données &amp; documents</span>
              </button>
            ) : (
              <div className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 p-3 space-y-2">
                <div className="flex items-start gap-2 text-[11px] font-semibold text-red-800 dark:text-red-200">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>
                    Cette action supprime définitivement vos sessions, fichiers du coffre privé, données cloud Firestore et cache local. Confirmer ?
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={rgpdBusy}
                    onClick={() => {
                      setRgpdBusy(true);
                      void eraseAllUserData().finally(() => {
                        setRgpdBusy(false);
                        setConfirmRgpdErase(false);
                      });
                    }}
                    className="flex-1 min-h-[36px] rounded-lg bg-red-600 hover:bg-red-700 text-xs font-bold text-white"
                  >
                    {rgpdBusy ? 'Suppression…' : 'Oui, tout supprimer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRgpdErase(false)}
                    className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </details>
    </div>
  );
};
