export type ParentRole = 'maman' | 'papa';
export type ProfileId = ParentRole | string;
export type OAuthProvider = 'Google' | 'Apple';
export type ThemeMode = 'light' | 'dark';
export type FamilyMode = 'together' | 'alternating';
export type CustodyParent = 'Maman' | 'Papa';
export type SchoolZone = 'Zone A' | 'Zone B' | 'Zone C';
export type WatchPrivacyLevel = 'complet' | 'discret' | 'prive';
export type RoutinePeriod = 'matin' | 'apres_ecole' | 'soir';
export type HapticSignatureId =
  | 'transition_douce'
  | 'fin_decompte'
  | 'rappel_rdv'
  | 'urgent_parent';

export type WatchPlatform =
  | 'watchOS'
  | 'Wear OS'
  | 'Garmin'
  | 'Fitbit / Pixel Watch'
  | 'Montre Enfant 4G/GPS'
  | 'BLE CapKid'
  | 'Wi-Fi CapKid';

export type ParentTabId = 'agenda' | 'routines' | 'docs' | 'direct' | 'settings';
export type KidTabId = 'routines' | 'school' | 'note' | 'docs';
export type ViewMode = 'split' | 'app' | 'hw';

export interface UserProfile {
  id: ParentRole;
  name: string;
  avatar: string;
  firstLoginDone: boolean;
  oauthProvider?: OAuthProvider;
  oauthEmail?: string;
  oauthDisplayName?: string;
  firebaseUid?: string;
  pin: string;
  pinHash?: string;
  pinSalt?: string;
  biometricEnabled: boolean;
  webAuthnCredentialId?: string;
  biometricDeviceLabel?: string;
  failedPinAttempts: number;
  totalFailedPinAttempts?: number;
  tempLockedUntilMs?: number;
  pinLockedOut: boolean;
}

export interface ChildAccount {
  id: string;
  name: string;
  avatar: string;
  pin: string;
  pinHash?: string;
  pinSalt?: string;
  failedPinAttempts?: number;
  tempLockedUntilMs?: number;
  createdAt: string;
}

export interface FamilySettings {
  familyId: string;
  familyMode: FamilyMode;
  custodyParent: CustodyParent;
  schoolZone: SchoolZone;
  watchPrivacy: WatchPrivacyLevel;
  theme: ThemeMode;
}

export type BuzzerPattern = 'court' | 'double' | 'melodie' | 'continu';

export interface BuzzerConfig {
  enabled: boolean;
  volumePct: number;
  pattern: BuzzerPattern;
  freqHz: number;
  endOfTimerBeep: boolean;
}

export interface BleUuidConfig {
  timerService: string;
  timerSetSeconds: string;
  timerControl: string;
  telemetry: string;
  buzzerControl: string;
  braceletService: string;
  hapticTrigger: string;
  buttonAck: string;
}

export interface RoutineStep {
  id: string;
  kidId?: string;
  period: RoutinePeriod;
  title: string;
  targetTime: string;
  durationMinutes: number;
  done: boolean;
  order: number;
}

export interface HapticSignatureConfig {
  id: HapticSignatureId;
  label: string;
  drv2605EffectId: number;
  patternSummary: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  time: string;
  vibSignature: HapticSignatureId;
  createdBy?: string;
}

export interface SchoolHolidayPeriod {
  id: string;
  name: string;
  zone: SchoolZone | 'Toutes zones';
  startDate: string;
  endDate: string;
}

export interface WatchSdkConfig {
  sdkName: string;
  appId: string;
  transport: string;
}

export interface PairedDevice {
  id: string;
  name: string;
  type: string;
  platform: WatchPlatform;
  connected: boolean;
  batteryPct: number;
  transport?: 'BLE' | 'Wi-Fi' | '4G/Cloud';
  addressOrEndpoint?: string;
  sdkConfig?: WatchSdkConfig;
}

export interface TimerTelemetry {
  voltageV: number;
  currentMa: number;
  motorState: 'IDLE' | 'STEPPING' | 'HOMING_ITR8102';
  opticalZeroReached: boolean;
  encoderPositionSteps: number;
}

export interface BleDeviceState {
  mode: 'simulator' | 'web_bluetooth';
  timerConnected: boolean;
  braceletConnected: boolean;
  watchConnected: boolean;
  timerSeconds: number;
  timerTargetSeconds: number;
  timerRunning: boolean;
  telemetry: TimerTelemetry;
  lastHapticLabel: string;
  lastHapticEffectId: number | null;
  lastAckAt: string | null;
  buzzerActive: boolean;
  lastBuzzerAt: string | null;
}

export interface ChildInboxItem {
  id: string;
  type: 'Note' | 'Message' | 'Activité' | 'Document';
  text: string;
  timestamp: string;
  kidId?: string;
  vaultDocId?: string;
  mimeType?: string;
  fileName?: string;
  fileSize?: string;
  filePreviewUrl?: string;
  read: boolean;
}

export interface KidActivity {
  id: string;
  title: string;
  slot: string;
  addedByChild?: boolean;
}

export interface HardwareLogEntry {
  id: string;
  timestamp: string;
  source: 'BLE-TIMER' | 'BLE-BRACELET' | 'WATCH' | 'WIFI' | 'SYNC' | 'AUTH' | 'PUSH';
  message: string;
}

export interface WatchSdkEnvelope {
  deviceName: string;
  platform: WatchPlatform;
  sdkName: string;
  transport: string;
  payloadJson: string;
}

export interface WatchNotificationPayload {
  title: string;
  body: string;
  formattedWatchText: string;
  privacyLevel: WatchPrivacyLevel;
  targetWatches: string[];
  sdkEnvelopes: WatchSdkEnvelope[];
  timestamp: string;
}

export interface CapKidPersistedData {
  parents: Record<ParentRole, UserProfile>;
  kids: ChildAccount[];
  settings: FamilySettings;
  bleUuids: BleUuidConfig;
  buzzerConfig: BuzzerConfig;
  vibConfigs: Record<HapticSignatureId, HapticSignatureConfig>;
  events: CalendarEvent[];
  routines: Record<RoutinePeriod, RoutineStep[]>;
  kidActivities: KidActivity[];
  devices: PairedDevice[];
  inbox: ChildInboxItem[];
}
