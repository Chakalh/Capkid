import type { BleUuidConfig, CapKidPersistedData, SchoolHolidayPeriod } from '../types/capkid';
import { hashPinSync } from '../services/PinCrypto';

export const DEFAULT_BLE_UUIDS: BleUuidConfig = {
  timerService: '6e400001-b5a3-f393-e0a9-e50e24dcca9e',
  timerSetSeconds: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  timerControl: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  telemetry: '6e400004-b5a3-f393-e0a9-e50e24dcca9e',
  buzzerControl: '6e400005-b5a3-f393-e0a9-e50e24dcca9e',
  braceletService: '6e400101-b5a3-f393-e0a9-e50e24dcca9e',
  hapticTrigger: '6e400102-b5a3-f393-e0a9-e50e24dcca9e',
  buttonAck: '6e400103-b5a3-f393-e0a9-e50e24dcca9e',
};

export const SCHOOL_HOLIDAYS_2026_2027: SchoolHolidayPeriod[] = [
  {
    id: 'hol-toussaint-2026',
    name: 'Vacances de la Toussaint',
    zone: 'Toutes zones',
    startDate: '2026-10-17',
    endDate: '2026-11-02',
  },
  {
    id: 'hol-noel-2026',
    name: 'Vacances de Noël',
    zone: 'Toutes zones',
    startDate: '2026-12-19',
    endDate: '2027-01-04',
  },
  {
    id: 'hol-hiver-a-2027',
    name: 'Vacances d’hiver (Zone A)',
    zone: 'Zone A',
    startDate: '2027-02-13',
    endDate: '2027-03-01',
  },
  {
    id: 'hol-hiver-b-2027',
    name: 'Vacances d’hiver (Zone B)',
    zone: 'Zone B',
    startDate: '2027-02-20',
    endDate: '2027-03-08',
  },
  {
    id: 'hol-hiver-c-2027',
    name: 'Vacances d’hiver (Zone C)',
    zone: 'Zone C',
    startDate: '2027-02-06',
    endDate: '2027-02-22',
  },
  {
    id: 'hol-printemps-a-2027',
    name: 'Vacances de printemps (Zone A)',
    zone: 'Zone A',
    startDate: '2027-04-10',
    endDate: '2027-04-26',
  },
  {
    id: 'hol-printemps-b-2027',
    name: 'Vacances de printemps (Zone B)',
    zone: 'Zone B',
    startDate: '2027-04-17',
    endDate: '2027-05-03',
  },
  {
    id: 'hol-printemps-c-2027',
    name: 'Vacances de printemps (Zone C)',
    zone: 'Zone C',
    startDate: '2027-04-03',
    endDate: '2027-04-19',
  },
];

export function createInitialCapKidData(): CapKidPersistedData {
  const mamanSalt = 'capkid-init-maman-salt-v2';
  const papaSalt = 'capkid-init-papa-salt-v2';
  const kidSalt = 'capkid-init-kid1-salt-v2';

  return {
    parents: {
      maman: {
        id: 'maman',
        name: 'Maman',
        avatar: '👩',
        firstLoginDone: false,
        pin: '',
        pinSalt: mamanSalt,
        pinHash: hashPinSync('4829', mamanSalt),
        biometricEnabled: false,
        failedPinAttempts: 0,
        totalFailedPinAttempts: 0,
        tempLockedUntilMs: 0,
        pinLockedOut: false,
      },
      papa: {
        id: 'papa',
        name: 'Papa',
        avatar: '👨',
        firstLoginDone: false,
        pin: '',
        pinSalt: papaSalt,
        pinHash: hashPinSync('7391', papaSalt),
        biometricEnabled: false,
        failedPinAttempts: 0,
        totalFailedPinAttempts: 0,
        tempLockedUntilMs: 0,
        pinLockedOut: false,
      },
    },
    kids: [
      {
        id: 'kid1',
        name: 'Léo',
        avatar: '🧒',
        pin: '',
        pinSalt: kidSalt,
        pinHash: hashPinSync('6158', kidSalt),
        createdAt: '2026-09-01',
      },
    ],
    settings: {
      familyId: 'famille-capkid-demo',
      familyMode: 'together',
      custodyParent: 'Maman',
      schoolZone: 'Zone B',
      watchPrivacy: 'complet',
      theme: 'light',
    },
    bleUuids: { ...DEFAULT_BLE_UUIDS },
    buzzerConfig: {
      enabled: true,
      volumePct: 75,
      pattern: 'double',
      freqHz: 2700,
      endOfTimerBeep: true,
    },
    vibConfigs: {
      transition_douce: {
        id: 'transition_douce',
        label: 'Transition douce',
        drv2605EffectId: 14,
        patternSummary: 'Double pulse doux (ID 14)',
      },
      fin_decompte: {
        id: 'fin_decompte',
        label: 'Fin de décompte',
        drv2605EffectId: 47,
        patternSummary: 'Rampe ascendante nette (ID 47)',
      },
      rappel_rdv: {
        id: 'rappel_rdv',
        label: 'Rappel RDV',
        drv2605EffectId: 24,
        patternSummary: 'Triple clic rythmé (ID 24)',
      },
      urgent_parent: {
        id: 'urgent_parent',
        label: 'Message urgent',
        drv2605EffectId: 58,
        patternSummary: 'Alerte forte continue (ID 58)',
      },
    },
    events: [
      {
        id: 'ev-1',
        title: 'Sortie école primaire',
        date: '2026-12-03',
        time: '16:30',
        vibSignature: 'rappel_rdv',
        createdBy: 'Maman',
      },
      {
        id: 'ev-2',
        title: 'Séance orthophonie',
        date: '2026-12-04',
        time: '17:15',
        vibSignature: 'transition_douce',
        createdBy: 'Papa',
      },
    ],
    routines: {
      matin: [
        { id: 'm1', kidId: 'kid1', period: 'matin', title: 'Se lever', targetTime: '07:00', durationMinutes: 5, done: false, order: 0 },
        { id: 'm2', kidId: 'kid1', period: 'matin', title: 'Aller aux toilettes', targetTime: '07:05', durationMinutes: 5, done: false, order: 1 },
        { id: 'm3', kidId: 'kid1', period: 'matin', title: 'Petit déjeuner', targetTime: '07:10', durationMinutes: 20, done: false, order: 2 },
        { id: 'm4', kidId: 'kid1', period: 'matin', title: 'Prendre traitement', targetTime: '07:30', durationMinutes: 5, done: false, order: 3 },
        { id: 'm5', kidId: 'kid1', period: 'matin', title: 'Se brosser les dents', targetTime: '07:35', durationMinutes: 5, done: false, order: 4 },
        { id: 'm6', kidId: 'kid1', period: 'matin', title: 'Se préparer', targetTime: '07:40', durationMinutes: 15, done: false, order: 5 },
      ],
      apres_ecole: [
        { id: 'a1', kidId: 'kid1', period: 'apres_ecole', title: 'Faire ses devoirs', targetTime: '17:00', durationMinutes: 20, done: false, order: 0 },
        { id: 'a2', kidId: 'kid1', period: 'apres_ecole', title: 'Revoir ses leçons', targetTime: '17:20', durationMinutes: 15, done: false, order: 1 },
        { id: 'a3', kidId: 'kid1', period: 'apres_ecole', title: "Préparer son sac d'école", targetTime: '17:35', durationMinutes: 10, done: false, order: 2 },
      ],
      soir: [
        { id: 's1', kidId: 'kid1', period: 'soir', title: 'Se brosser les dents', targetTime: '20:00', durationMinutes: 5, done: false, order: 0 },
        { id: 's2', kidId: 'kid1', period: 'soir', title: 'Préparer ses vêtements', targetTime: '20:05', durationMinutes: 10, done: false, order: 1 },
        { id: 's3', kidId: 'kid1', period: 'soir', title: 'Aller aux toilettes', targetTime: '20:15', durationMinutes: 5, done: false, order: 2 },
      ],
    },
    kidActivities: [
      { id: 'act-1', title: 'École élémentaire', slot: 'Lun–Ven · 08:30–16:30', addedByChild: false },
      { id: 'act-2', title: 'Natation (Piscine municipale)', slot: 'Mercredi · 14:30–15:30', addedByChild: false },
    ],
    devices: [
      {
        id: 'd1',
        name: 'Minuteur CapKid Salon',
        type: 'Minuteur Motorisé XIAO nRF52840',
        platform: 'BLE CapKid',
        connected: true,
        batteryPct: 92,
      },
      {
        id: 'd2',
        name: 'Bracelet de Léo',
        type: 'Bracelet Haptique DRV2605L',
        platform: 'BLE CapKid',
        connected: true,
        batteryPct: 86,
      },
      {
        id: 'd3',
        name: 'Montre de Maman',
        type: 'Apple Watch Series',
        platform: 'watchOS',
        connected: true,
        batteryPct: 78,
        sdkConfig: {
          sdkName: 'WatchConnectivity + APNs',
          appId: 'com.capkid.watchapp',
          transport: 'WCSession.transferUserInfo',
        },
      },
      {
        id: 'd4',
        name: 'Garmin Forerunner (Papa)',
        type: 'Garmin Connect IQ',
        platform: 'Garmin',
        connected: true,
        batteryPct: 84,
        sdkConfig: {
          sdkName: 'Garmin Connect IQ Mobile SDK',
          appId: 'a84c2f10-91b4-4d22-a910-capkid000001',
          transport: 'ConnectIQ.sendMessage (AppMessage)',
        },
      },
    ],
    inbox: [],
  };
}
