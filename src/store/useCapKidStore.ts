import { create } from 'zustand';
import { createInitialCapKidData, DEFAULT_BLE_UUIDS } from '../data/schoolHolidays';
import { AuthService, type AuthVerificationResult } from '../services/AuthService';
import { BleManagerService } from '../services/BleManagerService';
import { inferWifiWatchPlatform } from '../services/DeviceDiscoveryService';
import { DocumentVaultService } from '../services/DocumentVaultService';
import { FirebaseAuthService } from '../services/FirebaseAuthService';
import { firestoreSync } from '../services/FirestoreSyncService';
import { OfflineDbService } from '../services/OfflineDbService';
import { PushNotificationService } from '../services/PushNotificationService';
import { SecureVaultService } from '../services/SecureVaultService';
import { sanitizeWifiProbeInput } from '../services/SecuritySanitizer';
import { sanitizeSnapshotForLocalStore, StorageService } from '../services/StorageService';
import { createSyncService } from '../services/SyncService';
import { getDefaultSdkForPlatform, WatchNotificationService } from '../services/WatchNotificationService';
import type {
  BleDeviceState,
  BleUuidConfig,
  BuzzerConfig,
  CalendarEvent,
  CapKidPersistedData,
  ChildAccount,
  ChildInboxItem,
  CustodyParent,
  FamilyMode,
  HapticSignatureId,
  HardwareLogEntry,
  KidTabId,
  OAuthProvider,
  ParentRole,
  ParentTabId,
  ProfileId,
  RoutinePeriod,
  RoutineStep,
  SchoolZone,
  ThemeMode,
  ViewMode,
  WatchNotificationPayload,
  WatchPlatform,
  WatchPrivacyLevel,
  WatchSdkConfig,
} from '../types/capkid';

export type AuthStep = 'welcome' | 'oauth' | 'biometric_setup' | 'lock' | 'active';
export type CloudSyncStatus = 'offline' | 'syncing' | 'synced';

interface PushNotificationState {
  visible: boolean;
  title: string;
  body: string;
}

interface CapKidStore extends CapKidPersistedData {
  splashVisible: boolean;
  authStep: AuthStep;
  pendingProfileId: ProfileId | null;
  activeProfileId: ProfileId | null;
  parentTab: ParentTabId;
  kidTab: KidTabId;
  selectedRoutineKidId: string;
  selectedDocKidId: string;
  viewMode: ViewMode;
  docsModalOpen: boolean;
  oauthLoading: OAuthProvider | null;
  oauthError: string | null;
  cloudSyncStatus: CloudSyncStatus;
  pushPermission: NotificationPermission | 'unsupported';

  toastMessage: string | null;
  pushBanner: PushNotificationState;
  lastWatchPayload: WatchNotificationPayload;

  ble: BleDeviceState;
  hwLogs: HardwareLogEntry[];

  dismissSplash: () => void;
  setViewMode: (mode: ViewMode) => void;
  setDocsModalOpen: (open: boolean) => void;
  openProfileWelcome: () => void;
  selectProfile: (id: ProfileId) => void;
  signInFirstTimeOAuth: (provider: OAuthProvider) => Promise<void>;
  unlockLockedOutParentWithOAuth: (provider: OAuthProvider) => Promise<void>;
  clearOAuthError: () => void;
  unlockWithPin: (pin: string) => Promise<AuthVerificationResult>;
  unlockWithBiometric: (method: 'Face ID' | 'Touch ID / Empreinte') => Promise<{ success: boolean; reason?: string }>;
  authorizeBiometricAfterOAuth: () => Promise<{ success: boolean; reason?: string }>;
  skipBiometricSetup: () => void;
  enrollParentBiometric: (role: ParentRole) => Promise<{ success: boolean; reason?: string }>;
  unlinkParentBiometric: (role: ParentRole) => void;
  quickOpenKid: () => void;
  simulateFirstTimeOAuthReset: () => void;

  setParentTab: (tab: ParentTabId) => void;
  setKidTab: (tab: KidTabId) => void;
  toggleTheme: () => void;
  showToast: (msg: string) => void;
  hidePushBanner: () => void;
  triggerNotification: (title: string, body: string) => void;
  enableBackgroundPush: () => Promise<void>;

  setFamilyId: (familyId: string) => Promise<void>;
  connectCloudSync: () => Promise<void>;
  setFamilyMode: (mode: FamilyMode) => void;
  setCustodyParent: (parent: CustodyParent) => void;
  setSchoolZone: (zone: SchoolZone) => void;
  setWatchPrivacy: (privacy: WatchPrivacyLevel) => void;
  addEvent: (ev: Omit<CalendarEvent, 'id'>) => void;
  deleteEvent: (id: string) => void;

  setSelectedRoutineKidId: (kidId: string) => void;
  addRoutineStep: (period: RoutinePeriod, title: string, targetTime: string, durationMinutes: number, kidId?: string) => void;
  updateRoutineStep: (period: RoutinePeriod, stepId: string, patch: Partial<Pick<RoutineStep, 'title' | 'targetTime' | 'durationMinutes'>>) => void;
  moveRoutineStep: (period: RoutinePeriod, stepId: string, direction: 'up' | 'down') => void;
  deleteRoutineStep: (period: RoutinePeriod, stepId: string) => void;
  copyRoutineToKid: (fromKidId: string, toKidId: string, period: RoutinePeriod) => void;
  toggleKidRoutineStep: (period: RoutinePeriod, stepId: string) => void;
  renameVibSignature: (id: HapticSignatureId, newLabel: string) => void;

  addPairedDevice: (
    name: string,
    type: string,
    platform: WatchPlatform,
    options?: {
      transport?: 'BLE' | 'Wi-Fi' | '4G/Cloud';
      addressOrEndpoint?: string;
      batteryPct?: number;
    },
  ) => void;
  discoverAndPairBluetoothDevice: (mode?: 'capkid') => Promise<{
    connected: boolean;
    deviceName?: string;
    message: string;
  }>;
  pairWifiDevice: (name: string, endpointUrl: string, platform?: WatchPlatform) => void;
  updateDeviceSdk: (id: string, sdkConfig: WatchSdkConfig) => void;
  toggleDeviceConnection: (id: string) => void;
  removePairedDevice: (id: string) => void;
  updateBleUuids: (uuids: BleUuidConfig) => boolean;
  resetBleUuids: () => void;
  createKidAccount: (name: string, pin: string, avatar: string) => Promise<boolean>;
  updateKidPin: (kidId: string, pin: string) => Promise<boolean>;
  updateParentPin: (role: ParentRole, pin: string) => Promise<boolean>;
  toggleParentBiometric: (role: ParentRole) => Promise<void>;

  setSelectedDocKidId: (kidId: string) => void;
  addKidActivity: (title: string, slot: string) => void;
  sendKidInboxItem: (item: Omit<ChildInboxItem, 'id' | 'timestamp' | 'read'>) => void;
  addParentDocumentItem: (item: {
    kidId: string;
    vaultDocId: string;
    mimeType: string;
    fileName: string;
    fileSize: string;
    label?: string;
  }) => void;
  reassignInboxDocumentKid: (inboxId: string, kidId: string, vaultDocId?: string) => Promise<boolean>;
  renameInboxDocument: (inboxId: string, newLabel: string, vaultDocId?: string) => Promise<boolean>;
  syncPrivateVaultDocuments: () => Promise<void>;
  markInboxItemRead: (id: string) => void;
  deleteInboxDocument: (inboxId: string, vaultDocId?: string) => Promise<boolean>;
  revokeRemoteSessions: (sessionId?: string, all?: boolean) => Promise<number>;
  exportRgpdData: () => Promise<{ ok: boolean; fileName?: string }>;
  eraseAllUserData: () => Promise<void>;

  setTimerSeconds: (seconds: number, fromHardwareEncoder?: boolean) => void;
  adjustTimerMinutes: (deltaMinutes: number) => void;
  toggleTimerRunning: () => void;
  resetTimerZero: () => void;
  tickTimerSecond: () => void;
  updateBuzzerConfig: (patch: Partial<BuzzerConfig>) => void;
  toggleBuzzerMute: () => void;
  triggerTimerBuzzerTest: () => void;
  stopTimerBuzzer: () => void;
  triggerHapticTest: (signatureId?: HapticSignatureId) => void;
  simulateBraceletAck: () => void;
  attemptWebBluetoothPair: () => Promise<void>;
  clearHwLogs: () => void;
  addHwLog: (source: HardwareLogEntry['source'], message: string) => void;
  resetDemo: () => void;
}

function applyThemeToDom(theme: ThemeMode) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }
}

const initialPersisted = StorageService.load();
applyThemeToDom(initialPersisted.settings.theme);

let toastTimeout: ReturnType<typeof setTimeout> | null = null;
let pushTimeout: ReturnType<typeof setTimeout> | null = null;
let buzzerTimeout: ReturnType<typeof setTimeout> | null = null;

function pickPersisted(state: CapKidStore): CapKidPersistedData {
  return {
    parents: state.parents,
    kids: state.kids,
    settings: state.settings,
    bleUuids: state.bleUuids,
    buzzerConfig: state.buzzerConfig,
    vibConfigs: state.vibConfigs,
    events: state.events,
    routines: state.routines,
    kidActivities: state.kidActivities,
    devices: state.devices,
    inbox: state.inbox,
  };
}

let syncService: ReturnType<typeof createSyncService> | null = null;

function persistAndSync(state: CapKidStore) {
  const snapshot = pickPersisted(state);
  StorageService.save(snapshot);
  void OfflineDbService.saveSnapshot(snapshot);
  syncService?.broadcast(snapshot);
}

export const useCapKidStore = create<CapKidStore>((set, get) => {
  syncService = createSyncService((remoteData) => {
    applyThemeToDom(remoteData.settings.theme);
    set({
      ...remoteData,
    });
  });

  void OfflineDbService.loadSnapshot().then((cached) => {
    if (cached && cached.bleUuids && cached.parents) {
      applyThemeToDom(cached.settings.theme);
      set((s) => ({
        ...s,
        ...cached,
        bleUuids: cached.bleUuids || DEFAULT_BLE_UUIDS,
      }));
    }
  });

  void PushNotificationService.registerServiceWorker();

  const makeLog = (source: HardwareLogEntry['source'], message: string): HardwareLogEntry => ({
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toTimeString().slice(0, 8),
    source,
    message,
  });

  const attachCloudListeners = (familyId: string) => {
    firestoreSync.subscribe(familyId, {
      onSettingsUpdate: (patch) => {
        set((s) => ({
          settings: { ...s.settings, ...patch },
          cloudSyncStatus: 'synced',
        }));
      },
      onEventsUpdate: (events) => {
        set({ events, cloudSyncStatus: 'synced' });
        persistAndSync(get());
      },
      onRoutinesUpdate: (routines) => {
        set({ routines, cloudSyncStatus: 'synced' });
        persistAndSync(get());
      },
      onInboxUpdate: (inbox) => {
        set({ inbox, cloudSyncStatus: 'synced' });
        persistAndSync(get());
      },
      onLog: (msg) => {
        set((s) => ({
          cloudSyncStatus: 'synced',
          hwLogs: [makeLog('SYNC', msg), ...s.hwLogs].slice(0, 60),
        }));
      },
    });
  };

  return {
    ...initialPersisted,
    bleUuids: initialPersisted.bleUuids || { ...DEFAULT_BLE_UUIDS },

    splashVisible: true,
    authStep: 'welcome',
    pendingProfileId: null,
    activeProfileId: null,
    parentTab: 'agenda',
    kidTab: 'routines',
    selectedRoutineKidId: initialPersisted.kids[0]?.id || 'kid1',
    selectedDocKidId: 'all',
    viewMode: 'split',
    docsModalOpen: false,
    oauthLoading: null,
    oauthError: null,
    cloudSyncStatus: 'offline',
    pushPermission: PushNotificationService.getPermissionStatus(),

    toastMessage: null,
    pushBanner: { visible: false, title: '', body: '' },
    lastWatchPayload: WatchNotificationService.buildWatchRelayPayload(
      'CapKid prêt',
      'En attente de rappel ou décompte',
      initialPersisted.settings.watchPrivacy,
      initialPersisted.devices,
    ),

    ble: {
      mode: 'simulator',
      timerConnected: true,
      braceletConnected: true,
      watchConnected: initialPersisted.devices.some((d) => d.connected && d.platform !== 'BLE CapKid'),
      timerSeconds: 0,
      timerTargetSeconds: 0,
      timerRunning: false,
      telemetry: BleManagerService.computeSimulatedTelemetry(0, false, false),
      lastHapticLabel: 'Aucune vibration active',
      lastHapticEffectId: null,
      lastAckAt: null,
      buzzerActive: false,
      lastBuzzerAt: null,
    },

    hwLogs: [
      makeLog('BLE-TIMER', 'XIAO nRF52840 CapKid-Timer connecté (24BYJ48 · DRV8834 · ITR8102 · EC11 · INA219)'),
      makeLog('BLE-BRACELET', 'XIAO nRF52840 CapKid-Bracelet connecté (DRV2605L · Bouton KRS0611)'),
    ],

    dismissSplash: () => set({ splashVisible: false }),
    setViewMode: (mode) => set({ viewMode: mode }),
    setDocsModalOpen: (open) => set({ docsModalOpen: open }),

    showToast: (msg) => {
      if (toastTimeout) clearTimeout(toastTimeout);
      set({ toastMessage: msg });
      toastTimeout = setTimeout(() => {
        set({ toastMessage: null });
      }, 2400);
    },

    hidePushBanner: () => {
      if (pushTimeout) clearTimeout(pushTimeout);
      set((s) => ({ pushBanner: { ...s.pushBanner, visible: false } }));
    },

    triggerNotification: (title, body) => {
      if (pushTimeout) clearTimeout(pushTimeout);
      const state = get();
      const watchPayload = WatchNotificationService.buildWatchRelayPayload(
        title,
        body,
        state.settings.watchPrivacy,
        state.devices,
      );
      set((s) => ({
        pushBanner: { visible: true, title, body },
        lastWatchPayload: watchPayload,
        hwLogs: [
          makeLog(
            'WATCH',
            `SDK (${watchPayload.sdkEnvelopes.map((e) => e.sdkName).join(' + ') || 'Aucun'}) : ${watchPayload.formattedWatchText}`,
          ),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      void PushNotificationService.dispatchParentPush(
        state.settings.familyId,
        title,
        body,
        state.settings.watchPrivacy,
      ).then((res) => {
        if (res.dispatchedServer || res.dispatchedSystemNotification) {
          set((s) => ({
            hwLogs: [
              makeLog(
                'PUSH',
                `Relais Push (${res.channel}${res.dispatchedSystemNotification ? ' + OS Notification' : ''}) : ${title}`,
              ),
              ...s.hwLogs,
            ].slice(0, 60),
          }));
        }
      });
      pushTimeout = setTimeout(() => {
        set((s) => ({ pushBanner: { ...s.pushBanner, visible: false } }));
      }, 3600);
    },

    enableBackgroundPush: async () => {
      const state = get();
      const role = state.activeProfileId || 'maman';
      const res = await PushNotificationService.requestPermissionAndRegister(
        state.settings.familyId,
        role,
      );
      set((s) => ({
        pushPermission: res.permission,
        hwLogs: [
          makeLog(
            'PUSH',
            `Notifications arrière-plan : permission=${res.permission}, serveur=${res.registeredOnServer ? 'enregistré' : 'local'}`,
          ),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      get().showToast(
        res.permission === 'granted'
          ? 'Notifications Push activées (Service Worker + Serveur)'
          : 'Autorisation de notification refusée ou indisponible',
      );
    },

    openProfileWelcome: () =>
      set({
        authStep: 'welcome',
        activeProfileId: null,
        pendingProfileId: null,
        oauthError: null,
        oauthLoading: null,
      }),

    selectProfile: (id) => {
      const state = get();
      if (AuthService.isParentProfile(id)) {
        if (AuthService.requiresFirstTimeOAuth(id, state.parents)) {
          set({ pendingProfileId: id, authStep: 'oauth', oauthError: null, oauthLoading: null });
          return;
        }
        set({ pendingProfileId: id, authStep: 'lock', oauthError: null });
        return;
      }

      const anyParentVerified =
        state.parents.maman.firstLoginDone || state.parents.papa.firstLoginDone;
      if (!anyParentVerified) {
        get().showToast(
          'Première utilisation : validez d’abord un profil Parent via Google ou Apple.',
        );
        return;
      }
      set({ pendingProfileId: id, authStep: 'lock', oauthError: null });
    },

    clearOAuthError: () => set({ oauthError: null }),

    signInFirstTimeOAuth: async (provider) => {
      const state = get();
      const id = state.pendingProfileId;
      if (!AuthService.isParentProfile(id) || state.oauthLoading) return;

      set({ oauthLoading: provider, oauthError: null });
      try {
        const result =
          provider === 'Google'
            ? await FirebaseAuthService.signInParentWithGoogle(id, state.settings.familyId)
            : await FirebaseAuthService.signInParentWithApple(id, state.settings.familyId);

        const sessionReady = await SecureVaultService.exchangeFirebaseTokenForSession(
          result.familyId,
          id,
        );

        const updatedParent = AuthService.completeOAuthLink(
          get().parents[id],
          result.provider,
          {
            uid: result.uid,
            email: result.email,
            displayName: result.displayName,
          },
        );

        set((s) => ({
          parents: { ...s.parents, [id]: updatedParent },
          settings: { ...s.settings, familyId: result.familyId },
          activeProfileId: id,
          pendingProfileId: id,
          authStep: 'biometric_setup',
          parentTab: 'agenda',
          oauthLoading: null,
          oauthError: null,
          hwLogs: [
            makeLog(
              'AUTH',
              `Firebase ${result.provider} vérifié pour ${updatedParent.name} (${sessionReady ? 'session courte + coffre matériel' : 'mode local'})`,
            ),
            ...s.hwLogs,
          ].slice(0, 60),
        }));
        persistAndSync(get());
        await get().connectCloudSync();
        get().showToast(`Compte ${result.provider} vérifié · Configurez la biométrie`);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : `Impossible de finaliser la connexion ${provider}.`;
        set((s) => ({
          oauthLoading: null,
          oauthError: message,
          hwLogs: [makeLog('AUTH', `Erreur OAuth ${provider} : ${message}`), ...s.hwLogs].slice(0, 60),
        }));
      }
    },

    unlockLockedOutParentWithOAuth: async (provider) => {
      const state = get();
      const id = state.pendingProfileId;
      if (!AuthService.isParentProfile(id) || state.oauthLoading) return;

      set({ oauthLoading: provider, oauthError: null });
      try {
        const result =
          provider === 'Google'
            ? await FirebaseAuthService.signInParentWithGoogle(id, state.settings.familyId)
            : await FirebaseAuthService.signInParentWithApple(id, state.settings.familyId);

        const currentParent = get().parents[id];
        if (!AuthService.verifyOAuthIdentityMatch(currentParent, result.uid, result.email)) {
          throw new Error(
            `Ce compte (${result.email}) ne correspond pas à l'identité liée au profil ${currentParent.name} (${currentParent.oauthEmail}).`,
          );
        }

        await SecureVaultService.exchangeFirebaseTokenForSession(result.familyId, id);

        const unlockedParent = AuthService.completeOAuthLink(
          AuthService.resetPinLockout(currentParent),
          result.provider,
          {
            uid: result.uid,
            email: result.email,
            displayName: result.displayName,
          },
        );

        set((s) => ({
          parents: { ...s.parents, [id]: unlockedParent },
          settings: { ...s.settings, familyId: result.familyId },
          activeProfileId: id,
          authStep: 'active',
          parentTab: 'agenda',
          oauthLoading: null,
          oauthError: null,
          hwLogs: [
            makeLog(
              'AUTH',
              `Déblocage validé par OAuth ${result.provider} pour ${unlockedParent.name}`,
            ),
            ...s.hwLogs,
          ].slice(0, 60),
        }));
        persistAndSync(get());
        await get().connectCloudSync();
        get().showToast(`Identité ${result.provider} vérifiée · Profil débloqué`);
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : `Vérification ${provider} échouée.`;
        set((s) => ({
          oauthLoading: null,
          oauthError: message,
          hwLogs: [makeLog('AUTH', `Échec déblocage OAuth : ${message}`), ...s.hwLogs].slice(0, 60),
        }));
      }
    },

    unlockWithPin: async (pin) => {
      const state = get();
      const id = state.pendingProfileId;
      if (!id) return { success: false, reason: 'Aucun profil sélectionné.' };

      const isParent = AuthService.isParentProfile(id);
      const localRes = AuthService.verifyPin(id, pin, state.parents, state.kids);

      // Fail closed immediately if local lockout/cooldown is active
      if (!localRes.success && (localRes.lockedOut || localRes.tempLocked)) {
        return localRes;
      }

      // Consult authoritative backend backup PIN state when a session is active
      const serverCheck = await SecureVaultService.verifyBackupPinOnServer(
        state.settings.familyId,
        isParent ? id : 'kid',
        pin,
      );

      const finalOk = serverCheck.handledByServer ? serverCheck.ok : localRes.success;
      if (!finalOk) {
        if (isParent) {
          let updatedParent = state.parents[id];
          if (serverCheck.handledByServer) {
            if (serverCheck.requiresFullReauth) {
              updatedParent = {
                ...updatedParent,
                pinLockedOut: true,
                tempLockedUntilMs: 0,
                failedPinAttempts: 5,
                totalFailedPinAttempts: 10,
              };
            } else if (serverCheck.tempLocked && serverCheck.retryAfterSec) {
              updatedParent = {
                ...updatedParent,
                tempLockedUntilMs: Date.now() + serverCheck.retryAfterSec * 1000,
                failedPinAttempts: 5,
                pinLockedOut: false,
              };
            } else {
              updatedParent = AuthService.applyFailedPinAttempt(updatedParent);
            }
          } else {
            updatedParent = AuthService.applyFailedPinAttempt(updatedParent);
          }

          set((s) => ({
            parents: { ...s.parents, [id]: updatedParent },
            hwLogs: [
              makeLog(
                'AUTH',
                updatedParent.pinLockedOut
                  ? `Profil ${updatedParent.name} bloqué — reconnexion Google/Apple requise`
                  : updatedParent.tempLockedUntilMs && updatedParent.tempLockedUntilMs > Date.now()
                    ? `Verrouillage temporaire 5 min activé (${updatedParent.name})`
                    : `Échec PIN ${updatedParent.name} (${updatedParent.failedPinAttempts}/5)`,
              ),
              ...s.hwLogs,
            ].slice(0, 60),
          }));
          persistAndSync(get());
        } else {
          const nextKids = state.kids.map((k) =>
            k.id === id ? AuthService.applyFailedChildPinAttempt(k) : k,
          );
          set((s) => ({
            kids: nextKids,
            hwLogs: [
              makeLog('AUTH', 'Échec code PIN Enfant'),
              ...s.hwLogs,
            ].slice(0, 60),
          }));
          persistAndSync(get());
        }

        return serverCheck.handledByServer
          ? {
              success: false,
              tempLocked: serverCheck.tempLocked,
              lockedOut: serverCheck.requiresFullReauth,
              retryAfterSec: serverCheck.retryAfterSec,
              attemptsRemaining: serverCheck.attemptsRemaining,
              reason: serverCheck.error || localRes.reason,
            }
          : localRes;
      }

      if (isParent) {
        const resetParent = AuthService.resetPinLockout(state.parents[id]);
        set((s) => ({
          parents: { ...s.parents, [id]: resetParent },
          activeProfileId: id,
          authStep: 'active',
          parentTab: 'agenda',
          hwLogs: [makeLog('AUTH', `Session déverrouillée par PIN (${resetParent.name})`), ...s.hwLogs].slice(0, 60),
        }));
        persistAndSync(get());
      } else {
        set((s) => ({
          kids: s.kids.map((k) => (k.id === id ? AuthService.resetChildPinLockout(k) : k)),
          activeProfileId: id,
          authStep: 'active',
          kidTab: 'routines',
          hwLogs: [makeLog('AUTH', 'Session Enfant déverrouillée par PIN'), ...s.hwLogs].slice(0, 60),
        }));
        persistAndSync(get());
      }
      return { success: true };
    },

    unlockWithBiometric: async (method) => {
      const state = get();
      const id = state.pendingProfileId;
      if (!AuthService.isParentProfile(id)) {
        return { success: false, reason: 'Profil parent requis.' };
      }
      const res = await AuthService.verifyBiometric(state.parents[id], method);
      if (!res.success) {
        const reason = res.reason || 'Biométrie indisponible ou annulée';
        set((s) => ({
          hwLogs: [makeLog('AUTH', `Échec ${method} (${state.parents[id].name}) : ${reason}`), ...s.hwLogs].slice(0, 60),
        }));
        get().showToast(reason);
        return { success: false, reason };
      }
      const resetParent = AuthService.resetPinLockout(state.parents[id]);
      set((s) => ({
        parents: { ...s.parents, [id]: resetParent },
        activeProfileId: id,
        authStep: 'active',
        parentTab: 'agenda',
        hwLogs: [
          makeLog('AUTH', `${resetParent.name} déverrouillé(e) par capteur appareil (${method})`),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      persistAndSync(get());
      get().showToast(`Déverrouillé par ${method}`);
      return { success: true };
    },

    enrollParentBiometric: async (role) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) {
        return { success: false, reason: 'Session parent requise.' };
      }
      const current = get().parents[role];
      const res = await AuthService.enrollDeviceBiometric(current);
      if (!res.success || !res.updatedProfile) {
        const reason = res.reason || 'Association biométrique annulée.';
        set((s) => ({
          hwLogs: [makeLog('AUTH', `Échec association biométrie ${current.name} : ${reason}`), ...s.hwLogs].slice(0, 60),
        }));
        get().showToast(reason);
        return { success: false, reason };
      }
      set((s) => ({
        parents: {
          ...s.parents,
          [role]: res.updatedProfile!,
        },
        hwLogs: [
          makeLog('AUTH', `${current.name} : capteur biométrique relié (${res.updatedProfile!.biometricDeviceLabel})`),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      persistAndSync(get());
      get().showToast(res.reason || 'Empreinte / Visage relié à cet appareil');
      return { success: true, reason: res.reason };
    },

    unlinkParentBiometric: (role) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => ({
        parents: {
          ...s.parents,
          [role]: {
            ...s.parents[role],
            biometricEnabled: false,
            webAuthnCredentialId: undefined,
            biometricDeviceLabel: undefined,
          },
        },
        hwLogs: [
          makeLog('AUTH', `Biométrie dissociée pour ${s.parents[role].name}`),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      persistAndSync(get());
      get().showToast('Biométrie dissociée de cet appareil');
    },

    authorizeBiometricAfterOAuth: async () => {
      const id = get().pendingProfileId;
      if (!AuthService.isParentProfile(id)) {
        return { success: false, reason: 'Profil parent introuvable.' };
      }
      const res = await get().enrollParentBiometric(id);
      if (res.success) {
        set({
          activeProfileId: id,
          authStep: 'active',
          parentTab: 'agenda',
        });
      }
      return res;
    },

    skipBiometricSetup: () => {
      const id = get().pendingProfileId;
      if (AuthService.isParentProfile(id)) {
        set((s) => ({
          parents: {
            ...s.parents,
            [id]: { ...s.parents[id], biometricEnabled: false },
          },
          activeProfileId: id,
          authStep: 'active',
          parentTab: 'agenda',
        }));
        persistAndSync(get());
        get().showToast('Accès configuré avec votre code PIN');
      } else {
        set({
          authStep: 'welcome',
          activeProfileId: null,
          pendingProfileId: null,
        });
      }
    },

    quickOpenKid: () => {
      const state = get();
      const anyParentVerified =
        state.parents.maman.firstLoginDone || state.parents.papa.firstLoginDone;
      if (!anyParentVerified) {
        set({ splashVisible: false, authStep: 'welcome', activeProfileId: null });
        get().showToast(
          'Validez d’abord un profil Parent via Google ou Apple.',
        );
        return;
      }
      const firstKid = state.kids[0];
      if (!firstKid) return;

      const isParentAlreadyUnlocked =
        state.authStep === 'active' && AuthService.isParentProfile(state.activeProfileId);
      const isKidAlreadyUnlocked =
        state.authStep === 'active' && state.activeProfileId === firstKid.id;

      if (isParentAlreadyUnlocked || isKidAlreadyUnlocked) {
        set({
          splashVisible: false,
          pendingProfileId: firstKid.id,
          activeProfileId: firstKid.id,
          authStep: 'active',
          kidTab: 'routines',
        });
        return;
      }

      set({
        splashVisible: false,
        pendingProfileId: firstKid.id,
        activeProfileId: null,
        authStep: 'lock',
        oauthError: null,
      });
      get().showToast('Saisissez le code PIN de l’enfant pour ouvrir son espace.');
    },

    simulateFirstTimeOAuthReset: () => {
      const state = get();
      const anyParentVerified = state.parents.maman.firstLoginDone || state.parents.papa.firstLoginDone;
      const anyParentLocked = Boolean(
        state.parents.maman.pinLockedOut ||
          state.parents.papa.pinLockedOut ||
          (state.parents.maman.tempLockedUntilMs ?? 0) > Date.now() ||
          (state.parents.papa.tempLockedUntilMs ?? 0) > Date.now(),
      );
      const isParentActive = state.authStep === 'active' && AuthService.isParentProfile(state.activeProfileId);
      if (anyParentLocked || (anyParentVerified && !isParentActive)) {
        get().showToast('Action bloquée : authentification parent requise.');
        return;
      }
      const famId = state.settings.familyId;
      void SecureVaultService.revokeSession(famId, undefined, true);
      void SecureVaultService.clearVault();
      void FirebaseAuthService.signOutSession();
      firestoreSync.unsubscribe();
      set((s) => ({
        parents: {
          maman: {
            ...s.parents.maman,
            firstLoginDone: false,
            oauthEmail: undefined,
            firebaseUid: undefined,
            biometricEnabled: false,
            webAuthnCredentialId: undefined,
            biometricDeviceLabel: undefined,
            failedPinAttempts: 0,
            totalFailedPinAttempts: 0,
            tempLockedUntilMs: 0,
            pinLockedOut: false,
          },
          papa: {
            ...s.parents.papa,
            firstLoginDone: false,
            oauthEmail: undefined,
            firebaseUid: undefined,
            biometricEnabled: false,
            webAuthnCredentialId: undefined,
            biometricDeviceLabel: undefined,
            failedPinAttempts: 0,
            totalFailedPinAttempts: 0,
            tempLockedUntilMs: 0,
            pinLockedOut: false,
          },
        },
        authStep: 'welcome',
        pendingProfileId: null,
        activeProfileId: null,
        oauthError: null,
        oauthLoading: null,
        cloudSyncStatus: 'offline',
      }));
      persistAndSync(get());
      get().showToast('Sessions révoquées · Mode 1ère connexion OAuth2 activé');
    },

    setParentTab: (tab) => set({ parentTab: tab }),
    setKidTab: (tab) => set({ kidTab: tab }),
    setSelectedRoutineKidId: (kidId) => set({ selectedRoutineKidId: kidId }),

    toggleTheme: () => {
      set((s) => {
        const nextTheme: ThemeMode = s.settings.theme === 'light' ? 'dark' : 'light';
        applyThemeToDom(nextTheme);
        return {
          settings: { ...s.settings, theme: nextTheme },
        };
      });
      persistAndSync(get());
    },

    setFamilyId: async (familyId) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      const clean = familyId.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
      if (!clean) return;
      set((s) => ({
        settings: { ...s.settings, familyId: clean },
      }));
      persistAndSync(get());
      await get().connectCloudSync();
    },

    connectCloudSync: async () => {
      const state = get();
      set({ cloudSyncStatus: 'syncing' });
      try {
        const res = await firestoreSync.ensureFamilyWorkspace(state.settings.familyId, pickPersisted(state));
        if (res.ok) {
          if (res.resolvedFamilyId !== get().settings.familyId) {
            set((s) => ({
              settings: { ...s.settings, familyId: res.resolvedFamilyId },
            }));
            persistAndSync(get());
          }
          attachCloudListeners(res.resolvedFamilyId);
          set({ cloudSyncStatus: 'synced' });
        } else {
          set({ cloudSyncStatus: 'offline' });
        }
      } catch {
        set({ cloudSyncStatus: 'offline' });
        get().showToast('Synchronisation cloud impossible sur cet identifiant famille');
      }
    },

    setFamilyMode: (mode) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => ({
        settings: { ...s.settings, familyMode: mode },
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.updateSettings(st.settings.familyId, st.settings);
    },

    setCustodyParent: (parent) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => ({
        settings: { ...s.settings, custodyParent: parent },
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.updateSettings(st.settings.familyId, st.settings);
    },

    setSchoolZone: (zone) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => ({
        settings: { ...s.settings, schoolZone: zone },
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.updateSettings(st.settings.familyId, st.settings);
      get().showToast(`Vacances scolaires : ${zone}`);
    },

    setWatchPrivacy: (privacy) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => ({
        settings: { ...s.settings, watchPrivacy: privacy },
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.updateSettings(st.settings.familyId, st.settings);
      get().showToast(`Confidentialité montre : ${privacy}`);
    },

    addEvent: (ev) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      const createdBy =
        get().activeProfileId === 'papa' ? 'Papa' : get().activeProfileId === 'maman' ? 'Maman' : 'Parent';
      const newEv: CalendarEvent = {
        ...ev,
        id: `ev_${Date.now()}`,
        createdBy,
      };
      set((s) => ({
        events: [newEv, ...s.events].sort((a, b) => `${a.date}T${a.time}`.localeCompare(`${b.date}T${b.time}`)),
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.upsertEvent(st.settings.familyId, newEv);
      get().triggerNotification('Rendez-vous ajouté', `${ev.title} (${ev.date} à ${ev.time})`);
    },

    deleteEvent: (id) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => ({
        events: s.events.filter((e) => e.id !== id),
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.removeEvent(st.settings.familyId, id);
    },

    addRoutineStep: (period, title, targetTime, durationMinutes, kidId) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      if (!title.trim()) return;
      let createdStep: RoutineStep | null = null;
      let targetKidName = 'l’enfant';
      set((s) => {
        const primaryKidId = s.kids[0]?.id || 'kid1';
        const resolvedKidId = kidId || s.selectedRoutineKidId || primaryKidId;
        const kidObj = s.kids.find((k) => k.id === resolvedKidId);
        if (kidObj) targetKidName = kidObj.name;
        const existing = s.routines[period];
        createdStep = {
          id: `step_${Date.now()}`,
          kidId: resolvedKidId,
          period,
          title: title.trim(),
          targetTime: targetTime || '08:00',
          durationMinutes: Math.max(1, Math.min(60, durationMinutes || 10)),
          done: false,
          order: existing.length,
        };
        return {
          routines: {
            ...s.routines,
            [period]: [...existing, createdStep],
          },
          hwLogs: [
            makeLog('SYNC', `Étape ajoutée (${period} · ${targetKidName}) : ${createdStep.title}`),
            ...s.hwLogs,
          ].slice(0, 60),
        };
      });
      const st = get();
      persistAndSync(st);
      if (createdStep) void firestoreSync.upsertRoutineStep(st.settings.familyId, createdStep);
      get().showToast(`Étape ajoutée pour ${targetKidName}`);
    },

    updateRoutineStep: (period, stepId, patch) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => ({
        routines: {
          ...s.routines,
          [period]: s.routines[period].map((st) => (st.id === stepId ? { ...st, ...patch } : st)),
        },
      }));
      const st = get();
      persistAndSync(st);
      const updated = st.routines[period].find((x) => x.id === stepId);
      if (updated) void firestoreSync.upsertRoutineStep(st.settings.familyId, updated);
    },

    moveRoutineStep: (period, stepId, direction) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => {
        const primaryKidId = s.kids[0]?.id || 'kid1';
        const allSteps = [...s.routines[period]];
        const targetStep = allSteps.find((st) => st.id === stepId);
        if (!targetStep) return s;
        const stepKidId = targetStep.kidId || primaryKidId;

        const kidIndices: number[] = [];
        allSteps.forEach((st, index) => {
          if ((st.kidId || primaryKidId) === stepKidId) {
            kidIndices.push(index);
          }
        });
        const posInKid = kidIndices.findIndex((globalIdx) => allSteps[globalIdx].id === stepId);
        if (posInKid === -1) return s;
        const neighborPosInKid = direction === 'up' ? posInKid - 1 : posInKid + 1;
        if (neighborPosInKid < 0 || neighborPosInKid >= kidIndices.length) return s;

        const fromIdx = kidIndices[posInKid];
        const toIdx = kidIndices[neighborPosInKid];
        const tmp = allSteps[fromIdx];
        allSteps[fromIdx] = allSteps[toIdx];
        allSteps[toIdx] = tmp;

        const reindexed = allSteps.map((st, order) => ({ ...st, order }));
        return {
          routines: {
            ...s.routines,
            [period]: reindexed,
          },
        };
      });
      const st = get();
      persistAndSync(st);
      st.routines[period].forEach((step) => {
        void firestoreSync.upsertRoutineStep(st.settings.familyId, step);
      });
    },

    deleteRoutineStep: (period, stepId) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => ({
        routines: {
          ...s.routines,
          [period]: s.routines[period]
            .filter((st) => st.id !== stepId)
            .map((st, order) => ({ ...st, order })),
        },
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.removeRoutineStep(st.settings.familyId, stepId);
    },

    copyRoutineToKid: (fromKidId, toKidId, period) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      if (!fromKidId || !toKidId || fromKidId === toKidId) return;
      const state = get();
      const primaryKidId = state.kids[0]?.id || 'kid1';
      const sourceSteps = (state.routines[period] || []).filter(
        (st) => (st.kidId || primaryKidId) === fromKidId,
      );
      if (sourceSteps.length === 0) {
        get().showToast('Aucune étape modèle à copier sur ce créneau');
        return;
      }

      const baseOrder = state.routines[period].length;
      const now = Date.now();
      const cloned: RoutineStep[] = sourceSteps.map((st, idx) => ({
        ...st,
        id: `step_${now}_${idx}`,
        kidId: toKidId,
        done: false,
        order: baseOrder + idx,
      }));
      const targetKidName = state.kids.find((k) => k.id === toKidId)?.name || 'l’enfant';

      set((s) => ({
        routines: {
          ...s.routines,
          [period]: [...s.routines[period], ...cloned],
        },
        hwLogs: [
          makeLog('SYNC', `Routine ${period} copiée pour ${targetKidName} (${cloned.length} étapes)`),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      const st = get();
      persistAndSync(st);
      cloned.forEach((step) => {
        void firestoreSync.upsertRoutineStep(st.settings.familyId, step);
      });
      get().showToast(`Routine copiée pour ${targetKidName}`);
    },

    toggleKidRoutineStep: (period, stepId) => {
      const state = get();
      const target = state.routines[period].find((st) => st.id === stepId);
      if (!target) return;
      const nextDone = !target.done;
      const primaryKidId = state.kids[0]?.id || 'kid1';
      const kidName =
        state.kids.find((k) => k.id === (target.kidId || primaryKidId))?.name || 'l’enfant';
      set((s) => ({
        routines: {
          ...s.routines,
          [period]: s.routines[period].map((st) => (st.id === stepId ? { ...st, done: nextDone } : st)),
        },
        hwLogs: [
          makeLog('SYNC', `Routine ${kidName} ${nextDone ? 'validée' : 'décochée'} : ${target.title}`),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      const st = get();
      persistAndSync(st);
      const updated = st.routines[period].find((x) => x.id === stepId);
      if (updated) void firestoreSync.upsertRoutineStep(st.settings.familyId, updated);
      if (nextDone) {
        get().triggerNotification('Étape de routine validée', `${target.title} terminée par ${kidName}`);
        get().triggerHapticTest('transition_douce');
      }
    },

    renameVibSignature: (id, newLabel) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      const clean = newLabel.trim();
      if (!clean) return;
      set((s) => ({
        vibConfigs: {
          ...s.vibConfigs,
          [id]: { ...s.vibConfigs[id], label: clean },
        },
      }));
      persistAndSync(get());
      get().showToast(`Signature renommée : ${clean}`);
    },

    addPairedDevice: (name, type, platform, options) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      const cleanName = name.trim() || type;
      const sdkConfig = getDefaultSdkForPlatform(platform);
      const transport =
        options?.transport ??
        (platform === 'Wi-Fi CapKid'
          ? 'Wi-Fi'
          : platform === 'Montre Enfant 4G/GPS'
            ? '4G/Cloud'
            : 'BLE');
      set((s) => {
        const nextDevices = [
          ...s.devices,
          {
            id: `dev_${Date.now()}`,
            name: cleanName,
            type,
            platform,
            connected: true,
            batteryPct: options?.batteryPct ?? 100,
            transport,
            addressOrEndpoint: options?.addressOrEndpoint,
            sdkConfig: options?.addressOrEndpoint
              ? { ...sdkConfig, appId: options.addressOrEndpoint }
              : sdkConfig,
          },
        ];
        return {
          devices: nextDevices,
          ble: {
            ...s.ble,
            watchConnected: nextDevices.some(
              (d) => d.connected && d.platform !== 'BLE CapKid' && d.platform !== 'Wi-Fi CapKid',
            ),
          },
          hwLogs: [
            makeLog(
              transport === 'Wi-Fi' ? 'WIFI' : 'WATCH',
              `Nouvel appareil associé (${transport}) : ${cleanName} (${options?.addressOrEndpoint || sdkConfig.sdkName})`,
            ),
            ...s.hwLogs,
          ].slice(0, 60),
        };
      });
      persistAndSync(get());
      get().showToast(`${cleanName} associé (${transport})`);
    },

    discoverAndPairBluetoothDevice: async (mode = 'capkid') => {
      if (get().authStep === 'active' && !AuthService.isParentProfile(get().activeProfileId)) {
        const msg = 'Seul un parent peut associer un périphérique Bluetooth.';
        get().showToast(msg);
        return { connected: false, message: msg };
      }
      const res = await BleManagerService.scanNearbyBluetoothDevice({
        mode,
        uuids: get().bleUuids,
      });

      if (res.connected && res.deviceName) {
        const detectedPlatform = res.platform ?? 'BLE CapKid';
        const existingIdx = get().devices.findIndex(
          (d) =>
            (res.deviceId && d.addressOrEndpoint === res.deviceId) ||
            d.name.toLowerCase() === res.deviceName!.toLowerCase(),
        );

        set((s) => {
          let nextDevices = s.devices;
          if (existingIdx >= 0) {
            nextDevices = s.devices.map((d, idx) =>
              idx === existingIdx
                ? {
                    ...d,
                    connected: true,
                    transport: 'BLE',
                    addressOrEndpoint: res.deviceId || d.addressOrEndpoint,
                    batteryPct: res.batteryPct ?? d.batteryPct,
                  }
                : d,
            );
          } else {
            const sdkConfig = getDefaultSdkForPlatform(detectedPlatform);
            nextDevices = [
              ...s.devices,
              {
                id: `ble_${Date.now()}`,
                name: res.deviceName!,
                type: 'Périphérique CapKid BLE',
                platform: detectedPlatform,
                connected: true,
                batteryPct: res.batteryPct ?? 100,
                transport: 'BLE',
                addressOrEndpoint: res.deviceId,
                sdkConfig,
              },
            ];
          }

          return {
            devices: nextDevices,
            ble: {
              ...s.ble,
              mode: 'web_bluetooth',
              timerConnected: true,
              watchConnected: nextDevices.some(
                (d) =>
                  d.connected &&
                  d.platform !== 'BLE CapKid' &&
                  d.platform !== 'Wi-Fi CapKid',
              ),
            },
            hwLogs: [makeLog('BLE-TIMER', res.message), ...s.hwLogs].slice(0, 60),
          };
        });
        persistAndSync(get());
      } else {
        set((s) => ({
          hwLogs: [makeLog('BLE-TIMER', res.message), ...s.hwLogs].slice(0, 60),
        }));
      }

      get().showToast(res.message);
      return {
        connected: res.connected,
        deviceName: res.deviceName,
        message: res.message,
      };
    },

    pairWifiDevice: (name, endpointUrl, platform) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      const cleanUrl = endpointUrl.trim();
      const isRelayOrBridge =
        cleanUrl === 'phone-notification-bridge' || /^relay:[A-Z0-9]{6}$/i.test(cleanUrl);

      let storedEndpoint = cleanUrl;
      if (!isRelayOrBridge) {
        const sanitized = sanitizeWifiProbeInput(cleanUrl);
        if (!sanitized.valid) {
          get().showToast(sanitized.reason || 'Adresse Wi-Fi invalide.');
          return;
        }
        storedEndpoint = sanitized.displayTarget;
      }

      const resolvedPlatform =
        platform ?? inferWifiWatchPlatform(`${name} ${storedEndpoint}`, 'Wear OS');
      const cleanName =
        name.trim() ||
        (resolvedPlatform === 'Wi-Fi CapKid'
          ? `Appareil Wi-Fi (${storedEndpoint})`
          : `Montre ${resolvedPlatform}`);
      const deviceType =
        resolvedPlatform === 'Wi-Fi CapKid'
          ? 'Module Wi-Fi CapKid'
          : `Montre connectée Wi-Fi (${resolvedPlatform})`;

      get().addPairedDevice(cleanName, deviceType, resolvedPlatform, {
        transport: 'Wi-Fi',
        addressOrEndpoint: storedEndpoint,
      });
    },

    updateDeviceSdk: (id, sdkConfig) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => ({
        devices: s.devices.map((d) => (d.id === id ? { ...d, sdkConfig } : d)),
      }));
      persistAndSync(get());
      get().showToast(`Configuration SDK mise à jour (${sdkConfig.appId})`);
    },

    toggleDeviceConnection: (id) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => {
        const nextDevices = s.devices.map((d) => (d.id === id ? { ...d, connected: !d.connected } : d));
        return {
          devices: nextDevices,
          ble: {
            ...s.ble,
            watchConnected: nextDevices.some((d) => d.connected && d.platform !== 'BLE CapKid'),
          },
        };
      });
      persistAndSync(get());
    },

    removePairedDevice: (id) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set((s) => {
        const nextDevices = s.devices.filter((d) => d.id !== id);
        return {
          devices: nextDevices,
          ble: {
            ...s.ble,
            watchConnected: nextDevices.some((d) => d.connected && d.platform !== 'BLE CapKid'),
          },
        };
      });
      persistAndSync(get());
    },

    updateBleUuids: (uuids) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return false;
      const allValid = Object.values(uuids).every((u) => BleManagerService.isValidUuid(u));
      if (!allValid) {
        get().showToast('Format UUID invalide (attendu : 8-4-4-4-12 hex)');
        return false;
      }
      set((s) => ({
        bleUuids: { ...uuids },
        hwLogs: [makeLog('BLE-TIMER', `UUIDs BLE alignés avec firmware (${uuids.timerService.slice(0, 8)}...)`), ...s.hwLogs].slice(0, 60),
      }));
      persistAndSync(get());
      get().showToast('UUIDs BLE enregistrés');
      return true;
    },

    resetBleUuids: () => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      set({ bleUuids: { ...DEFAULT_BLE_UUIDS } });
      persistAndSync(get());
      get().showToast('UUIDs BLE par défaut restaurés');
    },

    createKidAccount: async (name, pin, avatar) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return false;
      const cleanName = name.trim();
      if (!cleanName || !AuthService.validatePinFormat(pin)) {
        get().showToast('Prénom et code PIN à 4 chiffres requis');
        return false;
      }
      if (AuthService.isWeakPin(pin)) {
        get().showToast('Code PIN trop faible (évitez 0000, 1234, suites ou répétitions)');
        return false;
      }
      const serverRes = await SecureVaultService.setBackupPinOnServer(
        get().settings.familyId,
        'kid',
        pin,
      );
      if (!serverRes.ok) {
        get().showToast(serverRes.error || 'Code PIN refusé');
        return false;
      }
      const hashed = AuthService.createHashedPinFields(pin);
      const nextKid: ChildAccount = {
        id: `kid_${Date.now()}`,
        name: cleanName,
        avatar: avatar || '🧒',
        ...hashed,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      set((s) => ({
        kids: [...s.kids, nextKid],
      }));
      persistAndSync(get());
      get().showToast(`Compte enfant ${cleanName} créé`);
      return true;
    },

    updateKidPin: async (kidId, pin) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return false;
      if (!AuthService.validatePinFormat(pin)) {
        get().showToast('Le code PIN doit comporter 4 chiffres');
        return false;
      }
      if (AuthService.isWeakPin(pin)) {
        get().showToast('Code PIN trop faible (évitez 0000, 1234, suites ou répétitions)');
        return false;
      }
      const serverRes = await SecureVaultService.setBackupPinOnServer(
        get().settings.familyId,
        'kid',
        pin,
      );
      if (!serverRes.ok) {
        get().showToast(serverRes.error || 'Code PIN refusé');
        return false;
      }
      const hashed = AuthService.createHashedPinFields(pin);
      set((s) => ({
        kids: s.kids.map((k) =>
          k.id === kidId ? { ...k, ...hashed, failedPinAttempts: 0, tempLockedUntilMs: 0 } : k,
        ),
      }));
      persistAndSync(get());
      get().showToast('Code PIN enfant mis à jour (chiffré)');
      return true;
    },

    updateParentPin: async (role, pin) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return false;
      if (!AuthService.validatePinFormat(pin)) {
        get().showToast('Le code PIN doit comporter 4 chiffres');
        return false;
      }
      if (AuthService.isWeakPin(pin)) {
        get().showToast('Code PIN trop faible (évitez 0000, 1234, suites ou répétitions)');
        return false;
      }
      const serverRes = await SecureVaultService.setBackupPinOnServer(
        get().settings.familyId,
        role,
        pin,
      );
      if (!serverRes.ok) {
        get().showToast(serverRes.error || 'Code PIN refusé');
        return false;
      }
      const hashed = AuthService.createHashedPinFields(pin);
      set((s) => ({
        parents: {
          ...s.parents,
          [role]: {
            ...s.parents[role],
            ...hashed,
            failedPinAttempts: 0,
            totalFailedPinAttempts: 0,
            tempLockedUntilMs: 0,
            pinLockedOut: false,
          },
        },
      }));
      persistAndSync(get());
      get().showToast(`PIN ${role === 'maman' ? 'Maman' : 'Papa'} mis à jour (chiffré)`);
      return true;
    },

    toggleParentBiometric: async (role) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      const current = get().parents[role];
      if (!current.biometricEnabled) {
        if (!current.webAuthnCredentialId) {
          await get().enrollParentBiometric(role);
          return;
        }
        set((s) => ({
          parents: {
            ...s.parents,
            [role]: { ...s.parents[role], biometricEnabled: true },
          },
        }));
        persistAndSync(get());
        get().showToast(`Biométrie activée pour ${current.name}`);
        return;
      }
      set((s) => ({
        parents: {
          ...s.parents,
          [role]: { ...s.parents[role], biometricEnabled: false },
        },
      }));
      persistAndSync(get());
      get().showToast(`Biométrie désactivée pour ${current.name}`);
    },

    addKidActivity: (title, slot) => {
      const clean = title.trim();
      if (!clean) return;
      const newAct = {
        id: `act_${Date.now()}`,
        title: clean,
        slot: slot.trim() || 'Ajouté par l’enfant',
        addedByChild: true,
      };
      const inboxItem: ChildInboxItem = {
        id: `inb_${Date.now()}`,
        type: 'Activité',
        text: `${clean} (${newAct.slot})`,
        timestamp: new Date().toTimeString().slice(0, 5),
        read: false,
      };
      set((s) => ({
        kidActivities: [...s.kidActivities, newAct],
        inbox: [inboxItem, ...s.inbox],
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.upsertInboxItem(st.settings.familyId, inboxItem);
      get().triggerNotification('Nouvelle activité enfant', clean);
    },

    sendKidInboxItem: (item) => {
      const entry: ChildInboxItem = {
        ...item,
        id: `inb_${Date.now()}`,
        timestamp: new Date().toTimeString().slice(0, 5),
        read: false,
      };
      set((s) => ({
        inbox: [entry, ...s.inbox],
        hwLogs: [makeLog('SYNC', `Envoi enfant (${item.type}) : ${item.text}`), ...s.hwLogs].slice(0, 60),
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.upsertInboxItem(st.settings.familyId, entry);
      get().triggerNotification(`${item.type} de l’enfant`, item.text);
    },

    setSelectedDocKidId: (kidId) => set({ selectedDocKidId: kidId || 'all' }),

    addParentDocumentItem: ({ kidId, vaultDocId, mimeType, fileName, fileSize, label }) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return;
      const cleanLabel = (label || fileName).trim().slice(0, 160);
      const entry: ChildInboxItem = {
        id: `inb_${Date.now()}`,
        type: 'Document',
        text: `Document : ${cleanLabel}`,
        timestamp: new Date().toTimeString().slice(0, 5),
        kidId,
        vaultDocId,
        mimeType,
        fileName: cleanLabel,
        fileSize,
        read: true,
      };
      set((s) => ({
        inbox: [entry, ...s.inbox],
        hwLogs: [makeLog('SYNC', `Document coffre privé ajouté pour ${kidId} : ${cleanLabel}`), ...s.hwLogs].slice(0, 60),
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.upsertInboxItem(st.settings.familyId, entry);
    },

    reassignInboxDocumentKid: async (inboxId, kidId, vaultDocId) => {
      const state = get();
      if (!AuthService.isParentProfile(state.activeProfileId)) {
        get().showToast('Seul un parent peut réaffecter un document.');
        return false;
      }
      const targetKid = state.kids.find((k) => k.id === kidId);
      if (!targetKid) {
        get().showToast('Enfant introuvable.');
        return false;
      }
      if (vaultDocId) {
        const res = await DocumentVaultService.updatePrivateDocument(vaultDocId, { kidId });
        if (!res.ok) {
          get().showToast(res.error || 'Réaffectation refusée.');
          return false;
        }
      }
      set((s) => ({
        inbox: s.inbox.map((m) => (m.id === inboxId ? { ...m, kidId } : m)),
      }));
      const st = get();
      persistAndSync(st);
      const updated = st.inbox.find((m) => m.id === inboxId);
      if (updated) void firestoreSync.upsertInboxItem(st.settings.familyId, updated);
      get().showToast(`Document associé à ${targetKid.name}`);
      return true;
    },

    renameInboxDocument: async (inboxId, newLabel, vaultDocId) => {
      const state = get();
      if (!AuthService.isParentProfile(state.activeProfileId)) {
        get().showToast('Seul un parent peut renommer un document.');
        return false;
      }
      const cleanLabel = newLabel.trim().slice(0, 120);
      if (!cleanLabel) {
        get().showToast('Libellé requis.');
        return false;
      }
      if (vaultDocId) {
        const res = await DocumentVaultService.updatePrivateDocument(vaultDocId, {
          displayName: cleanLabel,
        });
        if (!res.ok) {
          get().showToast(res.error || 'Renommage refusé.');
          return false;
        }
      }
      set((s) => ({
        inbox: s.inbox.map((m) =>
          m.id === inboxId
            ? { ...m, fileName: cleanLabel, text: `Document : ${cleanLabel}` }
            : m,
        ),
      }));
      const st = get();
      persistAndSync(st);
      const updated = st.inbox.find((m) => m.id === inboxId);
      if (updated) void firestoreSync.upsertInboxItem(st.settings.familyId, updated);
      get().showToast('Document renommé');
      return true;
    },

    syncPrivateVaultDocuments: async () => {
      const state = get();
      const res = await DocumentVaultService.listPrivateDocuments(state.settings.familyId);
      if (!res.ok || res.documents.length === 0) return;

      const primaryKidId = state.kids[0]?.id || 'kid1';
      let changed = false;
      const existingByVaultId = new Map<string, ChildInboxItem>();
      state.inbox.forEach((item) => {
        if (item.vaultDocId) existingByVaultId.set(item.vaultDocId, item);
      });

      const merged = [...state.inbox];
      for (const doc of res.documents) {
        const existing = existingByVaultId.get(doc.docId);
        if (!existing) {
          merged.unshift({
            id: `inb_vault_${doc.docId.slice(0, 8)}`,
            type: 'Document',
            text: `Document sécurisé : ${doc.displayName}`,
            timestamp: doc.createdAt.slice(11, 16) || '00:00',
            kidId: doc.kidId || primaryKidId,
            vaultDocId: doc.docId,
            mimeType: doc.mimeType,
            fileName: doc.displayName,
            fileSize: `${Math.max(1, Math.round(doc.sizeBytes / 1024))} Ko`,
            read: true,
          });
          changed = true;
        } else if (doc.kidId && existing.kidId !== doc.kidId) {
          const idx = merged.findIndex((i) => i.id === existing.id);
          if (idx >= 0) {
            merged[idx] = { ...merged[idx], kidId: doc.kidId };
            changed = true;
          }
        }
      }
      if (changed) {
        set({ inbox: merged });
        persistAndSync(get());
      }
    },

    markInboxItemRead: (id) => {
      set((s) => ({
        inbox: s.inbox.map((m) => (m.id === id ? { ...m, read: true } : m)),
      }));
      const st = get();
      persistAndSync(st);
      const updated = st.inbox.find((m) => m.id === id);
      if (updated) void firestoreSync.upsertInboxItem(st.settings.familyId, updated);
    },

    deleteInboxDocument: async (inboxId, vaultDocId) => {
      const state = get();
      if (!AuthService.isParentProfile(state.activeProfileId)) {
        get().showToast('Seul un parent peut supprimer un document.');
        return false;
      }
      if (vaultDocId) {
        const res = await DocumentVaultService.deletePrivateDocument(vaultDocId);
        if (!res.ok) {
          get().showToast(res.error || 'Suppression refusée.');
          return false;
        }
      }
      set((s) => ({
        inbox: s.inbox.filter((m) => m.id !== inboxId),
      }));
      const st = get();
      persistAndSync(st);
      void firestoreSync.removeInboxItem(st.settings.familyId, inboxId);
      get().showToast('Document supprimé du coffre privé');
      return true;
    },

    revokeRemoteSessions: async (sessionId, all = false) => {
      if (!AuthService.isParentProfile(get().activeProfileId)) return 0;
      const familyId = get().settings.familyId;
      const count = await SecureVaultService.revokeSession(familyId, sessionId, all);
      if (all || (sessionId && sessionId === SecureVaultService.getCurrentSessionId())) {
        set({
          authStep: 'welcome',
          activeProfileId: null,
          pendingProfileId: null,
        });
      }
      get().showToast(
        count > 0
          ? `${count} session(s) révoquée(s)`
          : 'Session révoquée localement',
      );
      return count;
    },

    exportRgpdData: async () => {
      const state = get();
      if (!AuthService.isParentProfile(state.activeProfileId)) {
        return { ok: false };
      }
      const serverExport = await SecureVaultService.exportServerRgpdData(state.settings.familyId);
      const safeLocal = sanitizeSnapshotForLocalStore(pickPersisted(state));

      const exportBundle = {
        exportedAt: new Date().toISOString(),
        regulation: 'RGPD (UE 2016/679) - Export des données personnelles CapKid',
        familySettings: safeLocal.settings,
        parents: {
          maman: {
            name: safeLocal.parents.maman.name,
            oauthProvider: safeLocal.parents.maman.oauthProvider,
            oauthEmail: safeLocal.parents.maman.oauthEmail,
            biometricEnabled: safeLocal.parents.maman.biometricEnabled,
          },
          papa: {
            name: safeLocal.parents.papa.name,
            oauthProvider: safeLocal.parents.papa.oauthProvider,
            oauthEmail: safeLocal.parents.papa.oauthEmail,
            biometricEnabled: safeLocal.parents.papa.biometricEnabled,
          },
        },
        kids: safeLocal.kids.map((k) => ({ id: k.id, name: k.name, createdAt: k.createdAt })),
        events: safeLocal.events,
        routines: safeLocal.routines,
        kidActivities: safeLocal.kidActivities,
        inbox: safeLocal.inbox.map(({ filePreviewUrl: _omit, ...rest }) => rest),
        devices: safeLocal.devices.map((d) => ({
          name: d.name,
          platform: d.platform,
          transport: d.transport,
        })),
        serverSecurityArchive: serverExport ?? undefined,
      };

      const fileName = `capkid-export-rgpd-${new Date().toISOString().slice(0, 10)}.json`;
      if (typeof document !== 'undefined') {
        const blob = new Blob([JSON.stringify(exportBundle, null, 2)], {
          type: 'application/json',
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
      get().showToast('Export RGPD téléchargé (données & audit)');
      return { ok: true, fileName };
    },

    eraseAllUserData: async () => {
      if (!AuthService.isParentProfile(get().activeProfileId)) {
        get().showToast('Seul un parent connecté peut effacer les données.');
        return;
      }
      const familyId = get().settings.familyId;
      await SecureVaultService.eraseServerRgpdData(familyId);
      await firestoreSync.deleteFamilyCloudData(familyId);
      await FirebaseAuthService.signOutSession();
      await SecureVaultService.clearVault();
      await OfflineDbService.eraseAll();
      StorageService.clear();

      const fresh = createInitialCapKidData();
      applyThemeToDom(fresh.settings.theme);
      set({
        ...fresh,
        authStep: 'welcome',
        pendingProfileId: null,
        activeProfileId: null,
        parentTab: 'agenda',
        kidTab: 'routines',
        selectedRoutineKidId: fresh.kids[0]?.id || 'kid1',
        selectedDocKidId: 'all',
        cloudSyncStatus: 'offline',
        hwLogs: [makeLog('AUTH', 'Effacement RGPD complet exécuté (local, cloud et coffre privé)')],
      });
      get().showToast('Toutes les données et fichiers ont été définitivement supprimés');
    },

    setTimerSeconds: (seconds, fromHardwareEncoder = false) => {
      const clamped = Math.max(0, Math.min(3600, Math.round(seconds)));
      set((s) => ({
        ble: {
          ...s.ble,
          timerSeconds: clamped,
          timerTargetSeconds: clamped,
          telemetry: BleManagerService.computeSimulatedTelemetry(clamped, s.ble.timerRunning, false),
        },
        hwLogs: [
          makeLog(
            'BLE-TIMER',
            fromHardwareEncoder
              ? `NOTIFY TIMER_SET_SECONDS (EC11) : ${Math.ceil(clamped / 60)} min (${clamped}s)`
              : `WRITE TIMER_SET_SECONDS : ${Math.ceil(clamped / 60)} min (${clamped}s)`,
          ),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
    },

    adjustTimerMinutes: (deltaMinutes) => {
      const next = Math.max(0, Math.min(3600, get().ble.timerSeconds + deltaMinutes * 60));
      get().setTimerSeconds(next, true);
    },

    toggleTimerRunning: () => {
      const current = get().ble;
      const nextSeconds = !current.timerRunning && current.timerSeconds <= 0 ? 300 : current.timerSeconds;
      const nextRunning = !current.timerRunning;
      set((s) => ({
        ble: {
          ...s.ble,
          timerSeconds: nextSeconds,
          timerRunning: nextRunning,
          telemetry: BleManagerService.computeSimulatedTelemetry(nextSeconds, nextRunning, false),
        },
        hwLogs: [
          makeLog(
            'BLE-TIMER',
            `WRITE TIMER_CONTROL : ${nextRunning ? 'START (DRV8834 actif)' : 'PAUSE'}`,
          ),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
    },

    resetTimerZero: () => {
      set((s) => ({
        ble: {
          ...s.ble,
          timerSeconds: 0,
          timerTargetSeconds: 0,
          timerRunning: false,
          telemetry: BleManagerService.computeSimulatedTelemetry(0, false, true),
        },
        hwLogs: [
          makeLog('BLE-TIMER', 'WRITE TIMER_CONTROL : RESET_ZERO -> Retour optique ITR8102 confirmé'),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
    },

    tickTimerSecond: () => {
      const s = get();
      if (!s.ble.timerRunning || s.ble.timerSeconds <= 0) return;
      const next = s.ble.timerSeconds - 1;
      if (next === 0) {
        const finConfig = s.vibConfigs.fin_decompte;
        const shouldBuzz = s.buzzerConfig.enabled && s.buzzerConfig.endOfTimerBeep;
        const now = new Date().toTimeString().slice(0, 8);
        const durationMs = shouldBuzz
          ? BleManagerService.playWebAudioBuzzerPreview(s.buzzerConfig)
          : 0;

        set((curr) => ({
          ble: {
            ...curr.ble,
            timerSeconds: 0,
            timerRunning: false,
            telemetry: BleManagerService.computeSimulatedTelemetry(0, false, true),
            lastHapticLabel: finConfig.label,
            lastHapticEffectId: finConfig.drv2605EffectId,
            buzzerActive: shouldBuzz,
            lastBuzzerAt: shouldBuzz ? now : curr.ble.lastBuzzerAt,
          },
          hwLogs: [
            makeLog('BLE-TIMER', 'Décompte terminé — Zéro optique ITR8102 atteint'),
            ...(shouldBuzz
              ? [
                  makeLog(
                    'BLE-TIMER',
                    BleManagerService.formatBuzzerLog(s.buzzerConfig, 'BUZZ_END_ALERT', curr.bleUuids),
                  ),
                ]
              : []),
            makeLog('BLE-BRACELET', BleManagerService.formatHapticLog(finConfig, curr.bleUuids)),
            ...curr.hwLogs,
          ].slice(0, 60),
        }));

        if (shouldBuzz) {
          if (buzzerTimeout) clearTimeout(buzzerTimeout);
          buzzerTimeout = setTimeout(() => {
            set((curr) => ({
              ble: { ...curr.ble, buzzerActive: false },
            }));
          }, Math.max(900, durationMs + 150));
        }

        get().triggerNotification('Fin du minuteur CapKid', 'Le temps imparti est écoulé.');
      } else {
        set((curr) => ({
          ble: {
            ...curr.ble,
            timerSeconds: next,
            telemetry: BleManagerService.computeSimulatedTelemetry(next, true, false),
          },
        }));
      }
    },

    updateBuzzerConfig: (patch) => {
      const curr = get().buzzerConfig;
      const next: BuzzerConfig = {
        ...curr,
        ...patch,
        volumePct: Math.max(0, Math.min(100, Math.round(patch.volumePct ?? curr.volumePct))),
        freqHz: Math.max(500, Math.min(6000, Math.round(patch.freqHz ?? curr.freqHz))),
      };
      set((s) => ({
        buzzerConfig: next,
        ble: {
          ...s.ble,
          buzzerActive: next.enabled ? s.ble.buzzerActive : false,
        },
        hwLogs: [
          makeLog(
            'BLE-TIMER',
            BleManagerService.formatBuzzerLog(next, 'CONFIG', s.bleUuids),
          ),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      persistAndSync(get());
    },

    toggleBuzzerMute: () => {
      const nextEnabled = !get().buzzerConfig.enabled;
      get().updateBuzzerConfig({ enabled: nextEnabled });
      get().showToast(
        nextEnabled
          ? `Buzzer minuteur activé (${get().buzzerConfig.volumePct}%)`
          : 'Buzzer minuteur mis en sourdine',
      );
    },

    triggerTimerBuzzerTest: () => {
      const state = get();
      if (!state.buzzerConfig.enabled) {
        get().showToast('Buzzer en sourdine — réactivez-le pour tester');
        return;
      }
      const durationMs = BleManagerService.playWebAudioBuzzerPreview(state.buzzerConfig);
      const now = new Date().toTimeString().slice(0, 8);
      set((s) => ({
        ble: {
          ...s.ble,
          buzzerActive: true,
          lastBuzzerAt: now,
        },
        hwLogs: [
          makeLog(
            'BLE-TIMER',
            BleManagerService.formatBuzzerLog(state.buzzerConfig, 'BUZZ_TEST', state.bleUuids),
          ),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      if (buzzerTimeout) clearTimeout(buzzerTimeout);
      buzzerTimeout = setTimeout(() => {
        set((s) => ({
          ble: { ...s.ble, buzzerActive: false },
        }));
      }, Math.max(700, durationMs + 150));
      get().showToast(`Buzzer testé (${state.buzzerConfig.volumePct}% · ${state.buzzerConfig.freqHz} Hz)`);
    },

    stopTimerBuzzer: () => {
      if (buzzerTimeout) {
        clearTimeout(buzzerTimeout);
        buzzerTimeout = null;
      }
      const state = get();
      set((s) => ({
        ble: { ...s.ble, buzzerActive: false },
        hwLogs: [
          makeLog(
            'BLE-TIMER',
            BleManagerService.formatBuzzerLog(state.buzzerConfig, 'BUZZ_STOP', state.bleUuids),
          ),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      get().showToast('Buzzer arrêté');
    },

    triggerHapticTest: (signatureId = 'rappel_rdv') => {
      const state = get();
      const cfg = state.vibConfigs[signatureId];
      set((s) => ({
        ble: {
          ...s.ble,
          lastHapticLabel: cfg.label,
          lastHapticEffectId: cfg.drv2605EffectId,
        },
        hwLogs: [makeLog('BLE-BRACELET', BleManagerService.formatHapticLog(cfg, state.bleUuids)), ...s.hwLogs].slice(0, 60),
      }));
      get().showToast(`Vibration envoyée : ${cfg.label} (DRV2605L #${cfg.drv2605EffectId})`);
    },

    simulateBraceletAck: () => {
      const now = new Date().toTimeString().slice(0, 8);
      set((s) => ({
        ble: {
          ...s.ble,
          timerRunning: false,
          telemetry: BleManagerService.computeSimulatedTelemetry(s.ble.timerSeconds, false, false),
          lastHapticLabel: 'Acquitté par bouton KRS0611',
          lastAckAt: now,
        },
        hwLogs: [
          makeLog('BLE-BRACELET', `NOTIFY BUTTON_ACK (KRS0611) : Acquittement enfant à ${now}`),
          ...s.hwLogs,
        ].slice(0, 60),
      }));
      get().triggerNotification('Bracelet acquitté', 'L’enfant a confirmé le rappel via le bouton KRS0611.');
    },

    attemptWebBluetoothPair: async () => {
      const res = await BleManagerService.requestRealWebBluetoothTimer(get().bleUuids);
      set((s) => ({
        ble: {
          ...s.ble,
          mode: res.connected ? 'web_bluetooth' : 'simulator',
        },
        hwLogs: [makeLog('BLE-TIMER', res.message), ...s.hwLogs].slice(0, 60),
      }));
      get().showToast(res.message);
    },

    clearHwLogs: () => set({ hwLogs: [] }),

    addHwLog: (source, message) =>
      set((s) => ({
        hwLogs: [makeLog(source, message), ...s.hwLogs].slice(0, 60),
      })),

    resetDemo: () => {
      const state = get();
      const anyParentVerified = state.parents.maman.firstLoginDone || state.parents.papa.firstLoginDone;
      const anyParentLocked = Boolean(
        state.parents.maman.pinLockedOut ||
          state.parents.papa.pinLockedOut ||
          (state.parents.maman.tempLockedUntilMs ?? 0) > Date.now() ||
          (state.parents.papa.tempLockedUntilMs ?? 0) > Date.now(),
      );
      const isParentActive =
        state.authStep === 'active' && AuthService.isParentProfile(state.activeProfileId);
      if (anyParentLocked || (anyParentVerified && !isParentActive)) {
        get().showToast('Réinitialisation bloquée : déverrouillez d’abord un profil parent.');
        return;
      }
      StorageService.clear();
      firestoreSync.unsubscribe();
      const fresh = createInitialCapKidData();
      applyThemeToDom(fresh.settings.theme);
      set({
        ...fresh,
        authStep: 'welcome',
        pendingProfileId: null,
        activeProfileId: null,
        parentTab: 'agenda',
        kidTab: 'routines',
        selectedRoutineKidId: fresh.kids[0]?.id || 'kid1',
        selectedDocKidId: 'all',
        cloudSyncStatus: 'offline',
        ble: {
          mode: 'simulator',
          timerConnected: true,
          braceletConnected: true,
          watchConnected: true,
          timerSeconds: 0,
          timerTargetSeconds: 0,
          timerRunning: false,
          telemetry: BleManagerService.computeSimulatedTelemetry(0, false, false),
          lastHapticLabel: 'Aucune vibration active',
          lastHapticEffectId: null,
          lastAckAt: null,
          buzzerActive: false,
          lastBuzzerAt: null,
        },
        hwLogs: [makeLog('SYNC', 'Données CapKid réinitialisées')],
      });
      void OfflineDbService.saveSnapshot(fresh);
      get().showToast('Application réinitialisée');
    },
  };
});
