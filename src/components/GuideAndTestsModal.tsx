import React, { useState } from 'react';
import { CheckCircle2, Copy, Play, X } from 'lucide-react';
import { AuthService } from '../services/AuthService';
import { BleManagerService } from '../services/BleManagerService';
import { StorageService } from '../services/StorageService';
import { WatchNotificationService } from '../services/WatchNotificationService';
import { createInitialCapKidData } from '../data/schoolHolidays';
import { useCapKidStore } from '../store/useCapKidStore';

interface GuideAndTestsModalProps {
  open: boolean;
  onClose: () => void;
}

interface TestResult {
  name: string;
  passed: boolean;
  detail: string;
}

export const GuideAndTestsModal: React.FC<GuideAndTestsModalProps> = ({ open, onClose }) => {
  const bleUuids = useCapKidStore((s) => s.bleUuids);
  const showToast = useCapKidStore((s) => s.showToast);
  const [results, setResults] = useState<TestResult[] | null>(null);

  if (!open) return null;

  const handleCopyCode = async (kind: 'dart' | 'c') => {
    const content =
      kind === 'dart'
        ? BleManagerService.generateDartBleUuidsFile(bleUuids)
        : BleManagerService.generateFirmwareHeaderFile(bleUuids);
    try {
      await navigator.clipboard?.writeText(content);
      showToast(kind === 'dart' ? 'ble_uuids.dart copié' : 'capkid_ble_uuids.h copié');
    } catch {
      showToast('Copie presse-papiers indisponible');
    }
  };

  const runInAppTests = () => {
    const data = createInitialCapKidData();
    const out: TestResult[] = [];

    // Test 1: AuthService strong PIN, weak PIN block, 5-attempt cooldown, 10-attempt OAuth lock
    const okPin = AuthService.verifyPin('maman', '4829', data.parents, data.kids);
    const badPin = AuthService.verifyPin('maman', '9999', data.parents, data.kids);
    const weakBlocked = AuthService.isWeakPin('1234') && AuthService.isWeakPin('0000');
    let lockedParent = data.parents.maman;
    for (let i = 0; i < 5; i += 1) {
      lockedParent = AuthService.applyFailedPinAttempt(lockedParent);
    }
    const tempBlocked = AuthService.verifyPin(
      'maman',
      '4829',
      { ...data.parents, maman: lockedParent },
      data.kids,
    );
    let hardLockedParent = lockedParent;
    for (let i = 0; i < 5; i += 1) {
      hardLockedParent = AuthService.applyFailedPinAttempt(hardLockedParent, Date.now() + 6 * 60 * 1000);
    }
    const unlocked = AuthService.resetPinLockout(hardLockedParent);
    out.push({
      name: 'AuthService (PIN fort + Blocage 5/10 essais → OAuth)',
      passed:
        okPin.success &&
        !badPin.success &&
        weakBlocked &&
        !tempBlocked.success &&
        hardLockedParent.pinLockedOut &&
        !unlocked.pinLockedOut,
      detail: 'PIN faibles bloqués, pause 5 min après 5 erreurs, reconnexion OAuth obligatoire après 10 erreurs',
    });

    // Test 2: StorageService XOR/Base64 roundtrip
    const encoded = StorageService.encodePayload(JSON.stringify(data.settings));
    const decoded = JSON.parse(StorageService.decodePayload(encoded));
    out.push({
      name: 'StorageService (Chiffrement local)',
      passed: decoded.schoolZone === data.settings.schoolZone,
      detail: `Aller-retour local chiffré validé (${encoded.length} octets)`,
    });

    // Test 3: BleManagerService GATT payload encoding & UUID alignment
    const secBytes = BleManagerService.encodeSecondsPayload(900);
    const decodedSec = new DataView(secBytes.buffer).getUint16(0, true);
    const tele = BleManagerService.computeSimulatedTelemetry(900, true, false);
    const validUuid = BleManagerService.isValidUuid(bleUuids.timerService);
    out.push({
      name: 'BleManagerService (nRF52840 GATT, INA219 & UUIDs)',
      passed: decodedSec === 900 && tele.motorState === 'STEPPING' && tele.currentMa > 100 && validUuid,
      detail: `900s -> uint16 LE [${secBytes[0]}, ${secBytes[1]}], moteur ${tele.motorState} (${tele.currentMa}mA), UUID valide`,
    });

    // Test 4: WatchNotificationService privacy + Garmin & Fitbit SDK envelopes
    const priv = WatchNotificationService.formatForPrivacy('Orthophoniste', '17:15', 'prive');
    const comp = WatchNotificationService.formatForPrivacy('Orthophoniste', '17:15', 'complet');
    const relay = WatchNotificationService.buildWatchRelayPayload(
      'Orthophoniste',
      '17:15',
      'discret',
      [
        {
          id: 'w_garmin',
          name: 'Garmin Venu 3',
          type: 'Montre connectée',
          platform: 'Garmin',
          connected: true,
          batteryPct: 88,
          sdkConfig: WatchNotificationService.getDefaultSdkForPlatform('Garmin'),
        },
        {
          id: 'w_fitbit',
          name: 'Fitbit Versa 4',
          type: 'Montre connectée',
          platform: 'Fitbit / Pixel Watch',
          connected: true,
          batteryPct: 79,
          sdkConfig: WatchNotificationService.getDefaultSdkForPlatform('Fitbit / Pixel Watch'),
        },
      ],
    );
    const hasGarmin = relay.sdkEnvelopes.some((e) => e.sdkName.includes('Garmin Connect IQ'));
    const hasFitbit = relay.sdkEnvelopes.some((e) => e.sdkName.includes('Fitbit Companion'));
    out.push({
      name: 'WatchNotificationService (Confidentialité + SDK Garmin/Fitbit)',
      passed: priv === 'Rappel CapKid au poignet' && comp.includes('17:15') && hasGarmin && hasFitbit,
      detail: 'Enveloppes Connect IQ (AppMessage) & Fitbit Companion (peerSocket) générées',
    });

    setResults(out);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Architecture, Guide de Build et Tests CapKid"
    >
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Architecture CapKid, Protocole BLE &amp; Guide de Build
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sync Cloud Firestore, IndexedDB hors-ligne, Push FCM/APNs, UUIDs XIAO nRF52840 et SDK Montres
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="capkid-scroll flex-1 overflow-y-auto p-5 space-y-5 text-xs text-slate-700 dark:text-slate-300">
          {/* Section 1: Project Architecture */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">
              01. Arborescence Feature-First (src/ + server.ts)
            </h3>
            <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[11px] text-slate-200 leading-relaxed">
{`server.ts                            # Express + API Push (/api/notifications/register & /push) + Vite
capacitor.config.ts                  # Configuration multiplateforme Android & Apple iOS
scripts/configure-mobile.mjs         # Permissions BLE, Face ID & Notifications Android/iOS
.github/workflows/build-mobile.yml   # Compilation auto GitHub : PWA + Android APK + Apple iOS IPA
public/sw-push.js                    # Push Notifications importé dans le Service Worker PWA (Workbox)
src/
├── types/capkid.ts                  # Profils, Verrouillage OAuth 5 essais, BleUuidConfig, WatchSdkConfig
├── data/schoolHolidays.ts           # Calendrier vacances scolaires Zone A/B/C & UUIDs par défaut
├── services/
│   ├── firebase.ts                  # Initialisation Firebase SDK & gestion d'erreurs Firestore
│   ├── FirebaseAuthService.ts       # OAuth2 réel Google & Apple (Firebase Auth signInWithPopup)
│   ├── AuthService.ts               # PIN 4 chiffres, blocage 5 essais + déverrouillage OAuth vérifié
│   ├── OfflineDbService.ts          # Base locale structurée IndexedDB (équivalent Drift/SQLite)
│   ├── FirestoreSyncService.ts      # Synchronisation Cloud temps réel multi-appareils (/families/{id})
│   ├── PushNotificationService.ts   # Abonnement Service Worker & relais FCM/APNs
│   ├── WatchNotificationService.ts  # SDK dédiés (Garmin Connect IQ, Fitbit Companion, watchOS, Wear OS, MQTT)
│   └── BleManagerService.ts         # Protocole XIAO nRF52840, UUIDs configurables & export .dart/.h
├── store/useCapKidStore.ts          # État réactif Zustand
└── tests/capkid.test.ts             # Suite de tests unitaires (node:test)`}
            </pre>
          </div>

          {/* Section 2: GATT Table */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                02. Caractéristiques BLE Seeed XIAO nRF52840 (Alignées firmware)
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyCode('dart')}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Copy className="h-3 w-3" />
                  <span>ble_uuids.dart</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyCode('c')}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Copy className="h-3 w-3" />
                  <span>capkid_ble_uuids.h</span>
                </button>
              </div>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-2">Caractéristique</th>
                    <th className="px-3 py-2">UUID actif</th>
                    <th className="px-3 py-2">Rôle matériel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono text-[11px]">
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">TIMER_SERVICE</td>
                    <td className="px-3 py-2 text-slate-500">{bleUuids.timerService}</td>
                    <td className="px-3 py-2 font-sans">Service GATT Minuteur CapKid</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">BRACELET_SERVICE</td>
                    <td className="px-3 py-2 text-slate-500">{bleUuids.braceletService}</td>
                    <td className="px-3 py-2 font-sans">Service GATT Bracelet Haptique</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">TIMER_SET_SECONDS</td>
                    <td className="px-3 py-2 text-slate-500">{bleUuids.timerSetSeconds}</td>
                    <td className="px-3 py-2 font-sans">Sync encodeur EC11 ↔ cadran tactile (uint16 LE)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">TIMER_CONTROL</td>
                    <td className="px-3 py-2 text-slate-500">{bleUuids.timerControl}</td>
                    <td className="px-3 py-2 font-sans">START / PAUSE / RESET_ZERO (DRV8834 + 24BYJ48)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">TELEMETRY</td>
                    <td className="px-3 py-2 text-slate-500">{bleUuids.telemetry}</td>
                    <td className="px-3 py-2 font-sans">Capteur INA219 (V, mA) &amp; zéro optique ITR8102</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">BUZZER_CONTROL</td>
                    <td className="px-3 py-2 text-slate-500">{bleUuids.buzzerControl}</td>
                    <td className="px-3 py-2 font-sans">Buzzer piézo (volume %, motif, fréquence Hz, TEST/STOP)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">HAPTIC_TRIGGER</td>
                    <td className="px-3 py-2 text-slate-500">{bleUuids.hapticTrigger}</td>
                    <td className="px-3 py-2 font-sans">ID d’effet DRV2605L (14, 24, 47, 58)</td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">BUTTON_ACK</td>
                    <td className="px-3 py-2 text-slate-500">{bleUuids.buttonAck}</td>
                    <td className="px-3 py-2 font-sans">Notify appui bouton KRS0611 vers parents</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: Mobile Build & Permissions */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">
              03. Guide de Build Mobile &amp; Permissions (Android APK/AAB · iOS IPA)
            </h3>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                <div className="font-bold text-slate-900 dark:text-slate-100">Android (AndroidManifest.xml)</div>
                <ul className="list-disc pl-4 space-y-1 text-[11px]">
                  <li><span className="font-mono">BLUETOOTH_SCAN</span> &amp; <span className="font-mono">BLUETOOTH_CONNECT</span> (API 31+)</li>
                  <li><span className="font-mono">ACCESS_FINE_LOCATION</span> (rétrocompatibilité BLE)</li>
                  <li><span className="font-mono">USE_BIOMETRIC</span> &amp; <span className="font-mono">POST_NOTIFICATIONS</span></li>
                  <li>GitHub Actions : <span className="font-mono">CapKid-Android.apk</span> (Capacitor + Gradle)</li>
                </ul>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-1.5">
                <div className="font-bold text-slate-900 dark:text-slate-100">Apple iOS / iPadOS (Info.plist)</div>
                <ul className="list-disc pl-4 space-y-1 text-[11px]">
                  <li><span className="font-mono">NSBluetoothAlwaysUsageDescription</span> (BLE minuteur &amp; bracelet)</li>
                  <li><span className="font-mono">NSFaceIDUsageDescription</span> &amp; <span className="font-mono">NSLocalNetworkUsageDescription</span></li>
                  <li><span className="font-mono">UIBackgroundModes</span> : <span className="font-mono">bluetooth-central</span>, <span className="font-mono">remote-notification</span></li>
                  <li>GitHub Actions : <span className="font-mono">CapKid-Apple-iOS.ipa</span> (Capacitor + Xcode)</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Section 4: Firebase Auth & 5-attempt OAuth recovery */}
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2">
              04. Authentification Google &amp; Apple + Déblocage OAuth (5 essais)
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mb-2">
              Après 5 tentatives de code PIN erronées sur un profil Parent, le déverrouillage local est bloqué (<span className="font-mono">pinLockedOut = true</span>) et nécessite une ré-authentification réelle Google ou Apple vérifiant l’UID/email lié.
            </p>
            <pre className="overflow-x-auto rounded-xl bg-slate-950 p-3 font-mono text-[10.5px] text-slate-200 leading-relaxed">
{`// Vérification OAuth lors du déblocage après 5 échecs PIN
const oauthUser = await FirebaseAuthService.signInParentWithGoogle();
const match = AuthService.verifyOAuthIdentityMatch(parentProfile, oauthUser);
if (match.ok) {
  parentProfile = AuthService.resetPinLockout(parentProfile);
}`}
            </pre>
          </div>

          {/* Section 5: Live Interactive Unit Tests */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                05. Vérification des Services Core (Tests Unitaires)
              </h3>
              <button
                type="button"
                onClick={runInAppTests}
                className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 px-3 text-xs font-bold text-white whitespace-nowrap"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Exécuter la suite</span>
              </button>
            </div>
            {results && (
              <div className="space-y-2">
                {results.map((r) => (
                  <div
                    key={r.name}
                    className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-2.5"
                  >
                    <div className="flex items-start gap-2">
                      <CheckCircle2
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          r.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600'
                        }`}
                      />
                      <div>
                        <div className="font-bold text-slate-900 dark:text-slate-100">{r.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">{r.detail}</div>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold ${
                        r.passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-600'
                      }`}
                    >
                      {r.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
