import crypto from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialCapKidData, DEFAULT_BLE_UUIDS } from '../data/schoolHolidays.ts';
import {
  validatePushNotificationBody,
  validatePushRegistrationBody,
  validateWatchHeartbeatBody,
  validateWatchPairingClaimBody,
  validateWatchPairingCreateBody,
  verifyFirebaseIdTokenWithCerts,
} from '../server/pushSecurity.ts';
import { AuthService, MAX_PARENT_PIN_ATTEMPTS } from '../services/AuthService.ts';
import { BleManagerService } from '../services/BleManagerService.ts';
import { DeviceDiscoveryService } from '../services/DeviceDiscoveryService.ts';
import {
  isSafeImageDataUrl,
  sanitizeSyncPayload,
  sanitizeWifiProbeInput,
} from '../services/SecuritySanitizer.ts';
import { StorageService } from '../services/StorageService.ts';
import { WatchNotificationService } from '../services/WatchNotificationService.ts';
import type { UserProfile } from '../types/capkid.ts';

test('AuthService verifies parent & child 4-digit PINs and rejects invalid PINs', () => {
  const data = createInitialCapKidData();

  assert.equal(AuthService.verifyPin('maman', '1234', data.parents, data.kids).success, true);
  assert.equal(AuthService.verifyPin('papa', '5678', data.parents, data.kids).success, true);
  assert.equal(AuthService.verifyPin('kid1', '0000', data.parents, data.kids).success, true);
  assert.equal(AuthService.verifyPin('maman', '0000', data.parents, data.kids).success, false);
  assert.equal(AuthService.validatePinFormat('12a4'), false);
});

test('AuthService enforces 5-attempt parent lockout requiring matching OAuth unlock', async () => {
  const data = createInitialCapKidData();
  let maman: UserProfile = {
    ...data.parents.maman,
    firebaseUid: 'uid_maman_999',
    oauthEmail: 'maman@capkid.fr',
  };

  for (let i = 0; i < MAX_PARENT_PIN_ATTEMPTS; i += 1) {
    maman = AuthService.applyFailedPinAttempt(maman);
  }
  assert.equal(maman.pinLockedOut, true);
  assert.equal(maman.failedPinAttempts, 5);

  // Even the valid PIN and biometrics must be rejected while pinLockedOut is true
  const blockedPin = AuthService.verifyPin('maman', '1234', { ...data.parents, maman }, data.kids);
  const blockedBio = await AuthService.verifyBiometric(maman, 'Face ID');
  assert.equal(blockedPin.success, false);
  assert.equal(blockedBio.success, false);

  // Wrong OAuth user cannot unlock
  const wrongOAuth = AuthService.verifyOAuthIdentityMatch(
    maman,
    'uid_intruder',
    'other@capkid.fr',
  );
  assert.equal(wrongOAuth, false);

  // Matching OAuth user unlocks cleanly
  const goodOAuth = AuthService.verifyOAuthIdentityMatch(
    maman,
    'uid_maman_999',
    'maman@capkid.fr',
  );
  assert.equal(goodOAuth, true);
  const unlocked = AuthService.resetPinLockout(maman);
  assert.equal(unlocked.pinLockedOut, false);
  assert.equal(unlocked.failedPinAttempts, 0);
});

test('AuthService handles first-time OAuth2 onboarding state transition', () => {
  const data = createInitialCapKidData();
  data.parents.maman.firstLoginDone = false;

  assert.equal(AuthService.requiresFirstTimeOAuth('maman', data.parents), true);
  const linked = AuthService.completeOAuthLink(data.parents.maman, 'Google', {
    uid: 'uid_maman_123',
    email: 'maman@exemple.fr',
    displayName: 'Maman',
  });
  assert.equal(linked.firstLoginDone, true);
  assert.equal(linked.oauthProvider, 'Google');
  assert.equal(linked.firebaseUid, 'uid_maman_123');
  assert.equal(linked.oauthEmail, 'maman@exemple.fr');
});

test('StorageService encodes and decodes persisted family state cleanly', () => {
  const data = createInitialCapKidData();
  const encoded = StorageService.encodePayload(JSON.stringify(data));
  const decoded = JSON.parse(StorageService.decodePayload(encoded));

  assert.equal(decoded.settings.schoolZone, 'Zone B');
  assert.equal(decoded.kids[0].name, 'Léo');
});

test('BleManagerService encodes GATT timer seconds, validates & exports UUIDs, and simulates INA219 telemetry', () => {
  const bytes = BleManagerService.encodeSecondsPayload(1500);
  const decodedSeconds = new DataView(bytes.buffer).getUint16(0, true);
  assert.equal(decodedSeconds, 1500);

  const haptic = BleManagerService.encodeHapticEffect(47);
  assert.equal(haptic[0], 47);

  const runningTelemetry = BleManagerService.computeSimulatedTelemetry(900, true, false);
  assert.equal(runningTelemetry.motorState, 'STEPPING');
  assert.ok(runningTelemetry.currentMa > 100);

  const homingTelemetry = BleManagerService.computeSimulatedTelemetry(0, false, true);
  assert.equal(homingTelemetry.motorState, 'HOMING_ITR8102');
  assert.equal(homingTelemetry.opticalZeroReached, true);

  assert.equal(BleManagerService.isValidUuid(DEFAULT_BLE_UUIDS.timerSetSeconds), true);
  assert.equal(BleManagerService.isValidUuid(DEFAULT_BLE_UUIDS.buzzerControl), true);
  assert.equal(BleManagerService.isValidUuid('invalid-uuid'), false);
  const dartCode = BleManagerService.generateDartBleUuidsFile(DEFAULT_BLE_UUIDS);
  assert.ok(dartCode.includes('class CapKidBleUuids'));
  assert.ok(dartCode.includes(DEFAULT_BLE_UUIDS.timerService));
  assert.ok(dartCode.includes(DEFAULT_BLE_UUIDS.buzzerControl));
  const firmwareHeader = BleManagerService.generateFirmwareHeaderFile(DEFAULT_BLE_UUIDS);
  assert.ok(firmwareHeader.includes('CAPKID_BUZZER_CONTROL_UUID'));
});

test('WatchNotificationService builds privacy-filtered payloads and Garmin/Fitbit SDK envelopes', () => {
  const data = createInitialCapKidData();

  assert.equal(
    WatchNotificationService.formatForPrivacy('Orthophoniste', '17:15', 'complet'),
    'Orthophoniste — 17:15',
  );
  assert.equal(
    WatchNotificationService.formatForPrivacy('Orthophoniste', '17:15', 'discret'),
    'Orthophoniste',
  );
  assert.equal(
    WatchNotificationService.formatForPrivacy('Orthophoniste', '17:15', 'prive'),
    'Rappel CapKid au poignet',
  );

  const payload = WatchNotificationService.buildWatchRelayPayload(
    'Rappel',
    'Devoirs',
    'discret',
    [
      ...data.devices,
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
  assert.equal(payload.targetWatches[0], 'Montre de Maman (watchOS)');
  assert.ok(payload.sdkEnvelopes.some((e) => e.sdkName.includes('Garmin Connect IQ')));
  assert.ok(payload.sdkEnvelopes.some((e) => e.sdkName.includes('Fitbit Companion')));
});

test('BleManagerService infers watch/hardware platform and DeviceDiscoveryService handles Wi-Fi endpoints', async () => {
  assert.equal(BleManagerService.inferPlatformFromName('Garmin Venu 3'), 'Garmin');
  assert.equal(BleManagerService.inferPlatformFromName('Fitbit Versa 4'), 'Fitbit / Pixel Watch');
  assert.equal(BleManagerService.inferPlatformFromName('Galaxy Watch6'), 'Wear OS');
  assert.equal(BleManagerService.inferPlatformFromName('CapKid-Timer'), 'BLE CapKid');

  const wifiSdk = WatchNotificationService.getDefaultSdkForPlatform('Wi-Fi CapKid');
  assert.ok(wifiSdk.transport.includes('Wi-Fi'));

  const emptyProbe = await DeviceDiscoveryService.probeWifiTarget('   ');
  assert.equal(emptyProbe.status, 'unreachable');

  assert.equal(DeviceDiscoveryService.inferWifiWatchPlatform('apple-watch.local'), 'watchOS');
  assert.equal(DeviceDiscoveryService.inferWifiWatchPlatform('Galaxy Watch 6'), 'Wear OS');
  assert.equal(DeviceDiscoveryService.inferWifiWatchPlatform('Garmin Fenix 7'), 'Garmin');
  assert.equal(DeviceDiscoveryService.inferWifiWatchPlatform('Pixel Watch 3'), 'Fitbit / Pixel Watch');
  assert.equal(DeviceDiscoveryService.inferWifiWatchPlatform('montre-enfant.local'), 'Montre Enfant 4G/GPS');
});

test('AuthService requires OAuth on first install and rejects biometric unlock when device WebAuthn credential is not linked', async () => {
  const data = createInitialCapKidData();
  assert.equal(data.parents.maman.firstLoginDone, false);
  assert.equal(data.parents.papa.firstLoginDone, false);
  assert.equal(data.parents.maman.biometricEnabled, false);
  assert.equal(AuthService.requiresFirstTimeOAuth('maman', data.parents), true);

  const res = await AuthService.verifyBiometric(
    { ...data.parents.maman, biometricEnabled: true },
    'Touch ID / Empreinte',
  );
  assert.equal(res.success, false);
  assert.ok(res.reason?.includes('non reliée'));
});

test('BleManagerService encodes timer buzzer GATT frame and computes pattern durations', () => {
  const data = createInitialCapKidData();
  assert.equal(data.buzzerConfig.enabled, true);
  assert.equal(data.buzzerConfig.endOfTimerBeep, true);
  assert.equal(data.buzzerConfig.pattern, 'double');

  const frame = BleManagerService.encodeBuzzerPayload(
    {
      enabled: true,
      volumePct: 80,
      pattern: 'melodie',
      freqHz: 2700,
      endOfTimerBeep: true,
    },
    'TEST',
  );
  assert.equal(frame.length, 6);
  assert.equal(frame[0], 1); // TEST
  assert.equal(frame[1], 1); // enabled
  assert.equal(frame[2], 80); // volumePct
  assert.equal(frame[3], 3); // melodie
  assert.equal(new DataView(frame.buffer).getUint16(4, true), 2700);

  const stopFrame = BleManagerService.encodeBuzzerPayload(data.buzzerConfig, 'STOP');
  assert.equal(stopFrame[0], 3); // STOP

  assert.equal(
    BleManagerService.playWebAudioBuzzerPreview({ ...data.buzzerConfig, enabled: false }),
    0,
  );
  assert.ok(BleManagerService.playWebAudioBuzzerPreview(data.buzzerConfig) > 0);
});

test('AuthService generates unique Firestore-safe personal family IDs instead of colliding on demo ID', () => {
  const famA = AuthService.buildPersonalFamilyId('7vNn2aXdx8fvkcrfuoZiTAxRf432');
  const famB = AuthService.buildPersonalFamilyId('9xKm3bYey9gwlgsgvpAjUBySg543');

  assert.match(famA, /^[a-zA-Z0-9_-]+$/);
  assert.notEqual(famA, 'famille-capkid-demo');
  assert.notEqual(famA, famB);
});

test('Routine steps include kidId association per child account', () => {
  const data = createInitialCapKidData();
  assert.ok(data.routines.matin.length > 0);
  assert.ok(data.routines.matin.every((step) => step.kidId === 'kid1'));
});

test('Security: SecuritySanitizer blocks SVG/HTML/JS URIs, external cleartext HTTP targets, and malformed sync payloads', () => {
  assert.equal(
    isSafeImageDataUrl('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk'),
    true,
  );
  assert.equal(isSafeImageDataUrl('data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+'), false);
  assert.equal(isSafeImageDataUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageDataUrl('data:text/html,<script>alert(1)</script>'), false);

  assert.equal(sanitizeWifiProbeInput('javascript:alert(1)').valid, false);
  assert.equal(sanitizeWifiProbeInput('http://user:pass@192.168.1.50').valid, false);
  assert.equal(sanitizeWifiProbeInput('http://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(sanitizeWifiProbeInput('192.168.1.50').valid, true);
  assert.equal(sanitizeWifiProbeInput('apple-watch.local').valid, true);

  const validSnapshot = createInitialCapKidData();
  validSnapshot.inbox.push({
    id: 'inb_xss',
    type: 'Document',
    text: 'Test doc',
    timestamp: '10:00',
    filePreviewUrl: 'data:image/svg+xml;base64,PHN2Zz4=',
    read: false,
  });
  const cleaned = sanitizeSyncPayload(validSnapshot);
  assert.ok(cleaned);
  assert.equal(cleaned.inbox[0].filePreviewUrl, undefined);
  assert.equal(sanitizeSyncPayload({ activeProfileId: 'maman' }), null);
});

test('Security: pushSecurity verifies RS256 Firebase JWT signatures and enforces push payload constraints', () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  const now = Math.floor(Date.now() / 1000);
  const signJwt = (headerObj: Record<string, unknown>, payloadObj: Record<string, unknown>) => {
    const h = Buffer.from(JSON.stringify(headerObj)).toString('base64url');
    const p = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
    const signer = crypto.createSign('RSA-SHA256');
    signer.update(`${h}.${p}`);
    signer.end();
    const sig = signer.sign(privateKey).toString('base64url');
    return `${h}.${p}.${sig}`;
  };

  const projectId = 'gen-lang-client-0553751297';
  const certs = { 'test-kid-1': publicKey };

  const validJwt = signJwt(
    { alg: 'RS256', kid: 'test-kid-1' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user_abc_123',
      email: 'parent@capkid.fr',
      email_verified: true,
      iat: now - 10,
      auth_time: now - 10,
      exp: now + 3600,
    },
  );
  const okRes = verifyFirebaseIdTokenWithCerts(validJwt, projectId, certs, now);
  assert.equal(okRes.valid, true);
  assert.equal(okRes.uid, 'user_abc_123');
  assert.equal(okRes.emailVerified, true);

  const expiredJwt = signJwt(
    { alg: 'RS256', kid: 'test-kid-1' },
    {
      aud: projectId,
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user_abc_123',
      iat: now - 4000,
      auth_time: now - 4000,
      exp: now - 5,
    },
  );
  assert.equal(verifyFirebaseIdTokenWithCerts(expiredJwt, projectId, certs, now).valid, false);

  const wrongAudJwt = signJwt(
    { alg: 'RS256', kid: 'test-kid-1' },
    {
      aud: 'other-project',
      iss: `https://securetoken.google.com/${projectId}`,
      sub: 'user_abc_123',
      iat: now - 10,
      auth_time: now - 10,
      exp: now + 3600,
    },
  );
  assert.equal(verifyFirebaseIdTokenWithCerts(wrongAudJwt, projectId, certs, now).valid, false);

  assert.equal(
    validatePushRegistrationBody({ familyId: 'famille-capkid-demo', role: 'maman' }).ok,
    false,
  );
  assert.equal(
    validatePushRegistrationBody({ familyId: '../etc/passwd', role: 'maman' }).ok,
    false,
  );
  assert.equal(
    validatePushRegistrationBody({ familyId: 'famille-7vNn2a', role: 'maman' }).ok,
    true,
  );

  const redacted = validatePushNotificationBody({
    familyId: 'famille-7vNn2a',
    title: 'Rendez-vous orthophonie',
    body: 'À 17h15 avec Léo',
    privacyLevel: 'prive',
  });
  assert.equal(redacted.ok, true);
  assert.equal(redacted.data?.title, 'Rappel CapKid');
  assert.equal(redacted.data?.body, '');
});

test('Watch pairing validators & detailed Wi-Fi scan enforce strict codes and honest results', async () => {
  assert.equal(
    validateWatchPairingCreateBody({ familyId: 'famille-demo-bad' }).ok,
    true,
  );
  assert.equal(
    validateWatchPairingCreateBody({ familyId: 'famille-capkid-demo' }).ok,
    false,
  );
  assert.equal(
    validateWatchPairingClaimBody({
      code: 'A7K9M2',
      watchName: 'Galaxy Watch Léo',
      platform: 'Wear OS',
      batteryPct: 84,
    }).ok,
    true,
  );
  assert.equal(
    validateWatchPairingClaimBody({
      code: 'BAD',
      watchName: 'Watch',
      platform: 'Wear OS',
    }).ok,
    false,
  );
  assert.equal(
    validateWatchHeartbeatBody({
      code: 'A7K9M2',
      watchSecret: 'a'.repeat(48),
      batteryPct: 80,
    }).ok,
    true,
  );
  assert.equal(
    validateWatchHeartbeatBody({
      code: 'A7K9M2',
      watchSecret: 'short',
    }).ok,
    false,
  );

  const summary = await DeviceDiscoveryService.scanWifiWatchesDetailed({
    filter: 'watchOS',
  });
  assert.equal(summary.probedCount, 1);
  assert.equal(summary.reachableCount, 0);
  assert.equal(summary.results[0].status, 'unreachable');
});
