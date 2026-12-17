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

test('AuthService verifies strong salted 4-digit PINs, blocks weak PINs, and enforces 5/10-attempt lockout', async () => {
  const data = createInitialCapKidData();

  assert.equal(AuthService.verifyPin('maman', '4829', data.parents, data.kids).success, true);
  assert.equal(AuthService.verifyPin('papa', '7391', data.parents, data.kids).success, true);
  assert.equal(AuthService.verifyPin('kid1', '6158', data.parents, data.kids).success, true);
  assert.equal(AuthService.verifyPin('maman', '0000', data.parents, data.kids).success, false);
  assert.equal(AuthService.validatePinFormat('12a4'), false);
  assert.equal(AuthService.isWeakPin('1234'), true);
  assert.equal(AuthService.isWeakPin('0000'), true);
  assert.equal(AuthService.isWeakPin('4829'), false);

  let maman: UserProfile = {
    ...data.parents.maman,
    firebaseUid: 'uid_maman_999',
    oauthEmail: 'maman@capkid.fr',
  };

  // Tier 1: 5 consecutive failures -> 5-minute temporary lock
  const baseMs = Date.now();
  for (let i = 0; i < MAX_PARENT_PIN_ATTEMPTS; i += 1) {
    maman = AuthService.applyFailedPinAttempt(maman, baseMs);
  }
  assert.equal(maman.pinLockedOut, false);
  assert.ok((maman.tempLockedUntilMs ?? 0) > baseMs);
  assert.equal(AuthService.verifyPin('maman', '4829', { ...data.parents, maman }, data.kids, baseMs).success, false);
  assert.equal((await AuthService.verifyBiometric(maman, 'Face ID', baseMs)).success, false);

  // Tier 2: 5 more failures after cooldown expiry (10 total) -> permanent lock requiring OAuth
  const afterCooldownMs = baseMs + 6 * 60 * 1000;
  for (let i = 0; i < MAX_PARENT_PIN_ATTEMPTS; i += 1) {
    maman = AuthService.applyFailedPinAttempt(maman, afterCooldownMs);
  }
  assert.equal(maman.pinLockedOut, true);
  assert.equal(maman.totalFailedPinAttempts, 10);

  const blockedPin = AuthService.verifyPin('maman', '4829', { ...data.parents, maman }, data.kids, afterCooldownMs);
  const blockedBio = await AuthService.verifyBiometric(maman, 'Face ID', afterCooldownMs);
  assert.equal(blockedPin.success, false);
  assert.equal(blockedBio.success, false);

  // Wrong OAuth user cannot unlock
  assert.equal(AuthService.verifyOAuthIdentityMatch(maman, 'uid_intruder', 'other@capkid.fr'), false);

  // Matching OAuth user unlocks cleanly
  assert.equal(AuthService.verifyOAuthIdentityMatch(maman, 'uid_maman_999', 'maman@capkid.fr'), true);
  const unlocked = AuthService.resetPinLockout(maman);
  assert.equal(unlocked.pinLockedOut, false);
  assert.equal(unlocked.failedPinAttempts, 0);
  assert.equal(unlocked.totalFailedPinAttempts, 0);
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
  assert.equal(sanitizeWifiProbeInput('https://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(sanitizeWifiProbeInput('127.0.0.1:3000').valid, false);
  assert.equal(sanitizeWifiProbeInput('localhost').valid, false);
  assert.equal(sanitizeWifiProbeInput('https://evil.com').valid, false);
  assert.equal(sanitizeWifiProbeInput('http://192.168.1.50/admin?cmd=reboot').valid, false);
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

  const protoPayload = JSON.parse(
    JSON.stringify(createInitialCapKidData()).replace('{', '{"__proto__":{"polluted":true},'),
  );
  assert.equal(sanitizeSyncPayload(protoPayload), null);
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

test('Security: AuthService.verifyOAuthIdentityMatch fails closed when no OAuth identity is linked', () => {
  const data = createInitialCapKidData();
  const unlinkedParent: UserProfile = {
    ...data.parents.maman,
    firebaseUid: undefined,
    oauthEmail: undefined,
  };

  assert.equal(
    AuthService.verifyOAuthIdentityMatch(unlinkedParent, 'uid_attacker', 'attacker@example.com'),
    false,
  );
});

test('Security: quickOpenKid requires child PIN when locked, openProfileWelcome clears activeProfileId, and pairWifiDevice blocks unsafe endpoints', async () => {
  const { useCapKidStore } = await import('../store/useCapKidStore.ts');

  // Enable a verified parent while keeping screen locked
  useCapKidStore.setState((s) => ({
    parents: {
      ...s.parents,
      maman: { ...s.parents.maman, firstLoginDone: true },
    },
    authStep: 'welcome',
    activeProfileId: null,
    pendingProfileId: null,
  }));

  // Clicking "Espace Enfant" from locked/welcome state must route to PIN lock, not active
  useCapKidStore.getState().quickOpenKid();
  assert.equal(useCapKidStore.getState().authStep, 'lock');
  assert.equal(useCapKidStore.getState().activeProfileId, null);
  assert.equal(useCapKidStore.getState().pendingProfileId, 'kid1');

  // When a parent is already active, quickOpenKid opens child space and openProfileWelcome clears activeProfileId
  useCapKidStore.setState({ authStep: 'active', activeProfileId: 'maman' });
  useCapKidStore.getState().quickOpenKid();
  assert.equal(useCapKidStore.getState().authStep, 'active');
  assert.equal(useCapKidStore.getState().activeProfileId, 'kid1');

  useCapKidStore.getState().openProfileWelcome();
  assert.equal(useCapKidStore.getState().authStep, 'welcome');
  assert.equal(useCapKidStore.getState().activeProfileId, null);

  // Child session cannot execute parent-only mutations (RBAC guard)
  useCapKidStore.setState({ authStep: 'active', activeProfileId: 'kid1' });
  const beforeEvents = useCapKidStore.getState().events.length;
  useCapKidStore.getState().addEvent({
    title: 'Kid escalation',
    date: '2026-12-20',
    time: '12:00',
    vibSignature: 'rappel_rdv',
  });
  assert.equal(useCapKidStore.getState().events.length, beforeEvents);

  // pairWifiDevice requires parent session, rejects unsafe endpoints, and sanitizes valid LAN targets
  useCapKidStore.setState({ authStep: 'active', activeProfileId: 'maman' });
  const initialCount = useCapKidStore.getState().devices.length;
  useCapKidStore.getState().pairWifiDevice('Evil Watch', 'javascript:alert(1)', 'Wear OS');
  useCapKidStore.getState().pairWifiDevice('Cred Watch', 'http://user:pass@192.168.1.50', 'Wear OS');
  useCapKidStore.getState().pairWifiDevice('Meta Watch', 'https://169.254.169.254/latest/meta-data/', 'Wear OS');
  useCapKidStore.getState().pairWifiDevice('Loopback Watch', 'http://127.0.0.1:3000', 'Wear OS');
  assert.equal(useCapKidStore.getState().devices.length, initialCount);

  useCapKidStore.getState().pairWifiDevice('Galaxy Watch LAN', 'http://192.168.1.45:8080/status', 'Wear OS');
  const devices = useCapKidStore.getState().devices;
  assert.equal(devices.length, initialCount + 1);
  assert.equal(devices[devices.length - 1].addressOrEndpoint, '192.168.1.45:8080');
});

test('Apple & Android platform detection recognizes iPhone, iPadOS (MacIntel+touch), macOS Safari, and Android Chrome', async () => {
  const { detectApplePlatform } = await import('../hooks/usePWAInstall.ts');

  const iphone = detectApplePlatform(
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
    'iPhone',
    5,
  );
  assert.equal(iphone.isIOS, true);
  assert.equal(iphone.isApple, true);
  assert.equal(iphone.isSafari, true);
  assert.equal(iphone.isAndroid, false);

  const ipad = detectApplePlatform(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
    'MacIntel',
    5,
  );
  assert.equal(ipad.isIOS, true);
  assert.equal(ipad.isApple, true);

  const mac = detectApplePlatform(
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15',
    'MacIntel',
    0,
  );
  assert.equal(mac.isIOS, false);
  assert.equal(mac.isMac, true);
  assert.equal(mac.isApple, true);

  const android = detectApplePlatform(
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
    'Linux armv8l',
    5,
  );
  assert.equal(android.isAndroid, true);
  assert.equal(android.isApple, false);
  assert.equal(android.isSafari, false);
});

test('Security: sessionSecurity issues short access tokens, rotates & revokes refresh tokens, and enforces PIN policies', async () => {
  const {
    createAppSession,
    eraseFamilySecurityState,
    isWeakPinServer,
    listUserSessions,
    resetPinHardLockAfterOAuth,
    revokeSessions,
    rotateRefreshSession,
    setServerBackupPin,
    verifyAccessToken,
    verifyServerBackupPin,
  } = await import('../server/sessionSecurity.ts');

  const familyId = 'famille-sec-test-1';
  const uid = 'uid_parent_sec_1';

  const sess = createAppSession({
    uid,
    familyId,
    role: 'maman',
    emailVerified: true,
    deviceLabel: 'iPhone CapKid',
  });
  assert.equal(verifyAccessToken(sess.accessToken).valid, true);
  assert.equal(listUserSessions(uid, familyId).length, 1);

  // Refresh rotation issues new refresh token and blocks reuse of old refresh token
  const rotated = rotateRefreshSession(sess.sessionId, sess.refreshToken);
  assert.equal(rotated.ok, true);
  assert.ok(rotated.refreshToken && rotated.refreshToken !== sess.refreshToken);

  const reuseAttempt = rotateRefreshSession(sess.sessionId, sess.refreshToken);
  assert.equal(reuseAttempt.ok, false);
  assert.equal(reuseAttempt.reuseDetected, true);
  // Session is revoked automatically after token reuse detection
  assert.equal(verifyAccessToken(rotated.accessToken!).valid, false);

  // Revoking all user sessions works cleanly
  const sess2 = createAppSession({
    uid,
    familyId,
    role: 'maman',
    emailVerified: true,
    deviceLabel: 'MacBook CapKid',
  });
  assert.equal(revokeSessions({ uid, familyId, all: true }), 1);
  assert.equal(verifyAccessToken(sess2.accessToken).valid, false);

  // Weak PINs rejected server-side
  assert.equal(isWeakPinServer('0000'), true);
  assert.equal(isWeakPinServer('1234'), true);
  assert.equal(setServerBackupPin(familyId, 'maman', '1234').ok, false);
  assert.equal(setServerBackupPin(familyId, 'maman', '4829').ok, true);

  // Wrong PIN triggers 5-attempt temp lock, then 10-attempt hard lock requiring OAuth reset
  const t0 = 1_700_000_000_000;
  for (let i = 0; i < 4; i += 1) {
    const r = verifyServerBackupPin(familyId, 'maman', '9999', t0 + i * 1000);
    assert.equal(r.ok, false);
    assert.equal(r.tempLocked, undefined);
  }
  const fifth = verifyServerBackupPin(familyId, 'maman', '9999', t0 + 5000);
  assert.equal(fifth.tempLocked, true);
  assert.equal(fifth.status, 423);

  // Even valid PIN is rejected during 5-minute temporary lock
  assert.equal(verifyServerBackupPin(familyId, 'maman', '4829', t0 + 10_000).ok, false);

  // After cooldown, 5 more errors (10 total) force full Google/Apple re-auth
  const t1 = t0 + 6 * 60 * 1000;
  for (let i = 0; i < 5; i += 1) {
    verifyServerBackupPin(familyId, 'maman', '9999', t1 + i * 1000);
  }
  const afterTen = verifyServerBackupPin(familyId, 'maman', '4829', t1 + 10_000);
  assert.equal(afterTen.ok, false);
  assert.equal(afterTen.requiresFullReauth, true);

  resetPinHardLockAfterOAuth(familyId, 'maman');
  assert.equal(verifyServerBackupPin(familyId, 'maman', '4829', t1 + 20_000).ok, true);
  eraseFamilySecurityState(familyId);
});

test('Security: documentVault enforces magic bytes, UUID filenames, Anti-IDOR, RBAC, 60s signed URLs, child filtering, and RGPD erasure', async () => {
  const {
    authorizeDocumentAccess,
    createSignedDocumentDownloadToken,
    detectMimeFromMagicBytes,
    eraseFamilyDocuments,
    listFamilyDocuments,
    readPrivateDocumentBuffer,
    updatePrivateDocumentMetadata,
    validateAndStorePrivateDocument,
    verifySignedDocumentDownloadToken,
  } = await import('../server/documentVault.ts');

  // Magic bytes detection & XSS/SVG spoof rejection
  const realPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  assert.equal(detectMimeFromMagicBytes(realPng), 'image/png');
  const spoofSvg = Buffer.from('<svg onload="alert(1)"></svg>', 'utf8');
  assert.equal(detectMimeFromMagicBytes(spoofSvg), null);

  const rejectedSpoof = validateAndStorePrivateDocument({
    familyId: 'fam-vault-1',
    ownerUid: 'uid-owner',
    authorizedUids: ['uid-owner'],
    claimedMimeType: 'image/png',
    claimedFileName: '../../etc/passwd.png',
    buffer: spoofSvg,
  });
  assert.equal(rejectedSpoof.ok, false);

  const stored = validateAndStorePrivateDocument({
    familyId: 'fam-vault-1',
    ownerUid: 'uid-owner',
    authorizedUids: ['uid-owner'],
    kidId: 'kid1',
    claimedMimeType: 'image/png',
    claimedFileName: '../../../secret carnet.png',
    buffer: realPng,
  });
  assert.equal(stored.ok, true);
  if (!stored.ok) return;

  // UUID storage name prevents path traversal & metadata leaks
  assert.match(stored.record.storageFilename, /^[0-9a-f-]{36}\.png$/i);
  assert.equal(stored.record.displayName.includes('..'), false);
  assert.ok(readPrivateDocumentBuffer(stored.record));

  // Child filtering & parent-only metadata reassignment
  assert.equal(listFamilyDocuments('fam-vault-1', 'uid-owner', 'kid1').length, 1);
  assert.equal(listFamilyDocuments('fam-vault-1', 'uid-owner', 'kid2').length, 0);

  // Anti-IDOR: intruder UID is denied read & delete
  const idorCheck = authorizeDocumentAccess(stored.record.docId, 'uid-intruder', 'maman', 'read');
  assert.equal(idorCheck.ok, false);
  if (!idorCheck.ok) assert.equal(idorCheck.status, 403);

  // RBAC: kid cannot update or delete parent-owned document even in same family
  stored.record.authorizedUids.add('uid-kid-in-family');
  const kidUpdateCheck = authorizeDocumentAccess(stored.record.docId, 'uid-kid-in-family', 'kid', 'update');
  assert.equal(kidUpdateCheck.ok, false);
  const kidDeleteCheck = authorizeDocumentAccess(stored.record.docId, 'uid-kid-in-family', 'kid', 'delete');
  assert.equal(kidDeleteCheck.ok, false);

  // Parent can reassign document to another child & rename safely
  assert.equal(authorizeDocumentAccess(stored.record.docId, 'uid-owner', 'maman', 'update').ok, true);
  const reassigned = updatePrivateDocumentMetadata(stored.record.docId, {
    kidId: 'kid2',
    displayName: 'Carnet de santé Emma.png',
  });
  assert.equal(reassigned?.kidId, 'kid2');
  assert.equal(listFamilyDocuments('fam-vault-1', 'uid-owner', 'kid1').length, 0);
  assert.equal(listFamilyDocuments('fam-vault-1', 'uid-owner', 'kid2').length, 1);

  // Signed URL verification, family binding & 60s expiry
  const nowSec = 1_700_000_000;
  const signed = createSignedDocumentDownloadToken(stored.record.docId, 'uid-owner', 'fam-vault-1', nowSec);
  const expParam = Number(new URLSearchParams(signed.url.split('?')[1]).get('exp'));
  const sigParam = String(new URLSearchParams(signed.url.split('?')[1]).get('sig'));
  assert.equal(verifySignedDocumentDownloadToken(stored.record.docId, 'uid-owner', 'fam-vault-1', expParam, sigParam, nowSec + 10), true);
  assert.equal(verifySignedDocumentDownloadToken(stored.record.docId, 'uid-intruder', 'fam-vault-1', expParam, sigParam, nowSec + 10), false);
  assert.equal(verifySignedDocumentDownloadToken(stored.record.docId, 'uid-owner', 'fam-other', expParam, sigParam, nowSec + 10), false);
  assert.equal(verifySignedDocumentDownloadToken(stored.record.docId, 'uid-owner', 'fam-vault-1', expParam, sigParam, nowSec + 61), false);

  // RGPD family erasure deletes files from private vault
  assert.equal(eraseFamilyDocuments('fam-vault-1'), 1);
  assert.equal(authorizeDocumentAccess(stored.record.docId, 'uid-owner', 'maman', 'read').ok, false);
});

test('Security: auditLogger redacts secrets/tokens/PINs and StorageService scrubs plaintext PINs', async () => {
  const { auditLogger } = await import('../server/auditLogger.ts');
  const entry = auditLogger.record({
    eventType: 'AUTH_PIN_VERIFIED',
    outcome: 'ALLOW',
    actorUid: 'uid-audit-1',
    ip: '127.0.0.1',
    familyId: 'fam-audit-1',
    meta: {
      role: 'maman',
      pin: '4829',
      accessToken: 'secret-jwt',
      refreshToken: 'secret-refresh',
      password: 'hunter2',
      email: 'parent@capkid.fr',
      authorization: 'Bearer abc',
    },
  });
  assert.equal(entry.meta?.role, 'maman');
  assert.equal('pin' in (entry.meta ?? {}), false);
  assert.equal('accessToken' in (entry.meta ?? {}), false);
  assert.equal('refreshToken' in (entry.meta ?? {}), false);
  assert.equal('password' in (entry.meta ?? {}), false);
  assert.equal('email' in (entry.meta ?? {}), false);
  assert.equal('authorization' in (entry.meta ?? {}), false);
  auditLogger.eraseFamily('fam-audit-1');

  const rawData = createInitialCapKidData();
  rawData.parents.maman.pin = '4829';
  rawData.kids[0].pin = '6158';
  const scrubbed = StorageService.sanitizeSnapshotForLocalStore(rawData);
  assert.equal(scrubbed.parents.maman.pin, '');
  assert.equal(scrubbed.kids[0].pin, '');
  assert.ok(scrubbed.parents.maman.pinHash && scrubbed.parents.maman.pinSalt);
  assert.ok(scrubbed.kids[0].pinHash && scrubbed.kids[0].pinSalt);
});

test('Security (Android & Apple iOS): Capacitor config and native manifest/plist hardening enforce TLS, backup block, and biometrics', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const capacitorConfig = (await import('../../capacitor.config.ts')).default;
  const {
    hardenAndroidManifestXml,
    hardenIosInfoPlist,
    verifyAndroidManifestSecurity,
    verifyIosInfoPlistSecurity,
  } = await import('../../scripts/configure-mobile.mjs');

  // Shared Capacitor WebView transport hardening for both Android & iOS builds
  assert.equal(capacitorConfig.server?.androidScheme, 'https');
  assert.equal(capacitorConfig.server?.iosScheme, 'capacitor');
  assert.equal(capacitorConfig.server?.cleartext, false);
  assert.equal(capacitorConfig.android?.allowMixedContent, false);
  assert.equal(capacitorConfig.ios?.allowsLinkPreview, false);

  // AndroidManifest.xml: forces allowBackup="false", usesCleartextTraffic="false", and required permissions
  const vulnerableAndroidManifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <application
        android:allowBackup="true"
        android:usesCleartextTraffic="true"
        android:label="@string/app_name">
    </application>
</manifest>`;
  assert.equal(verifyAndroidManifestSecurity(vulnerableAndroidManifest).ok, false);

  const hardenedAndroid = hardenAndroidManifestXml(vulnerableAndroidManifest);
  const androidCheck = verifyAndroidManifestSecurity(hardenedAndroid);
  assert.equal(androidCheck.ok, true);
  assert.equal(androidCheck.checks.disallowsBackup, true);
  assert.equal(androidCheck.checks.disallowsCleartextTraffic, true);
  assert.equal(androidCheck.checks.hasBiometricPermission, true);
  assert.equal(androidCheck.checks.hasCameraPermission, true);

  // Apple iOS Info.plist: forces ATS NSAllowsArbitraryLoads=false, export compliance, and Face ID / BLE usage strings
  const vulnerableIosPlist = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
\t<key>CFBundleDisplayName</key>
\t<string>CapKid</string>
\t<key>NSAppTransportSecurity</key>
\t<dict>
\t\t<key>NSAllowsArbitraryLoads</key>
\t\t<true/>
\t</dict>
</dict>
</plist>`;
  assert.equal(verifyIosInfoPlistSecurity(vulnerableIosPlist).ok, false);

  const hardenedIos = hardenIosInfoPlist(vulnerableIosPlist);
  const iosCheck = verifyIosInfoPlistSecurity(hardenedIos);
  assert.equal(iosCheck.ok, true);
  assert.equal(iosCheck.checks.disallowsArbitraryLoads, true);
  assert.equal(iosCheck.checks.hasExportCompliance, true);
  assert.equal(iosCheck.checks.hasFaceIdUsage, true);
  assert.equal(iosCheck.checks.hasBleUsage, true);

  // Service worker notification origin guard
  const swContent = fs.readFileSync(path.resolve(process.cwd(), 'public/sw-push.js'), 'utf8');
  assert.ok(swContent.includes('event.origin !== self.location.origin'));
  assert.ok(swContent.includes('clampNotificationText'));

  // Apple iOS 1024x1024 opaque RGB AppIcon validation (prevents Xcode actool failure)
  const appleIconBuf = fs.readFileSync(path.resolve(process.cwd(), 'public/apple-icon-1024.png'));
  assert.equal(appleIconBuf.subarray(0, 4).toString('hex'), '89504e47');
  assert.equal(appleIconBuf.readUInt32BE(16), 1024);
  assert.equal(appleIconBuf.readUInt32BE(20), 1024);
  assert.equal(appleIconBuf[25], 2);
});

test('Security: backend enforces session familyId scope isolation and blocks personal familyId pre-claim hijack', async () => {
  const { canBootstrapPersonalFamilyId, isFamilyScopeMatched } = await import(
    '../server/sessionSecurity.ts'
  );
  const {
    authorizeDocumentAccess,
    eraseFamilyDocuments,
    validateAndStorePrivateDocument,
  } = await import('../server/documentVault.ts');

  const victimUid = '7vNn2aXdx8fvkcrfuoZiTAxRf432';
  const attackerUid = '9xKm3bYey9gwlgsgvpAjUBySg543';
  const victimPersonalFamily = AuthService.buildPersonalFamilyId(victimUid);
  assert.equal(canBootstrapPersonalFamilyId(victimPersonalFamily, victimUid), true);
  assert.equal(canBootstrapPersonalFamilyId(victimPersonalFamily, attackerUid), false);
  assert.equal(canBootstrapPersonalFamilyId('famille-capkid-demo', victimUid), false);

  assert.equal(isFamilyScopeMatched('famille-A', 'famille-A'), true);
  assert.equal(isFamilyScopeMatched('famille-A', 'famille-B'), false);
  assert.equal(isFamilyScopeMatched(undefined, 'famille-capkid-demo'), false);
  assert.equal(isFamilyScopeMatched(undefined, 'famille-A'), true);

  const realPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const stored = validateAndStorePrivateDocument({
    familyId: 'famille-scope-B',
    ownerUid: 'uid-shared-user',
    authorizedUids: ['uid-shared-user'],
    claimedMimeType: 'image/png',
    claimedFileName: 'justif.png',
    buffer: realPng,
  });
  assert.equal(stored.ok, true);
  if (!stored.ok) return;

  // Access token bound to famille-scope-A must not read or delete doc in famille-scope-B
  const crossScope = authorizeDocumentAccess(
    stored.record.docId,
    'uid-shared-user',
    'maman',
    'read',
    'famille-scope-A',
  );
  assert.equal(crossScope.ok, false);
  if (!crossScope.ok) assert.equal(crossScope.status, 403);

  const sameScope = authorizeDocumentAccess(
    stored.record.docId,
    'uid-shared-user',
    'maman',
    'read',
    'famille-scope-B',
  );
  assert.equal(sameScope.ok, true);
  eraseFamilyDocuments('famille-scope-B');
});

test('Security: child PIN lockout, plaintext PIN rejection, strict family rehydration, and lockout reset protection', async () => {
  const { isStrictPersonalFamilyId } = await import('../server/sessionSecurity.ts');
  const { useCapKidStore } = await import('../store/useCapKidStore.ts');

  const data = createInitialCapKidData();
  // Legacy record with plaintext PIN only (no hash/salt) must fail closed
  const plaintextOnlyParent: UserProfile = {
    ...data.parents.maman,
    pin: '4829',
    pinHash: undefined,
    pinSalt: undefined,
  };
  assert.equal(
    AuthService.verifyPin('maman', '4829', { ...data.parents, maman: plaintextOnlyParent }, data.kids).success,
    false,
  );

  // Child PIN enforces 5-attempt cooldown lock
  let kid = data.kids[0];
  const t0 = 1_700_000_000_000;
  for (let i = 0; i < MAX_PARENT_PIN_ATTEMPTS; i += 1) {
    kid = AuthService.applyFailedChildPinAttempt(kid, t0 + i * 1000);
  }
  assert.ok((kid.tempLockedUntilMs ?? 0) > t0);
  assert.equal(AuthService.verifyPin('kid1', '6158', data.parents, [kid], t0 + 10_000).success, false);

  // Strict personal familyId helper only allows UID-matched 12-char personal IDs
  const uid = '7vNn2aXdx8fvkcrfuoZiTAxRf432';
  const personalId = AuthService.buildPersonalFamilyId(uid);
  assert.equal(isStrictPersonalFamilyId(personalId, uid), true);
  assert.equal(isStrictPersonalFamilyId('famille-custom-shared', uid), false);

  // resetDemo cannot clear an active parent lockout
  useCapKidStore.setState((s) => ({
    parents: {
      ...s.parents,
      maman: { ...s.parents.maman, firstLoginDone: true, pinLockedOut: true },
    },
    authStep: 'lock',
    activeProfileId: null,
  }));
  useCapKidStore.getState().resetDemo();
  assert.equal(useCapKidStore.getState().parents.maman.pinLockedOut, true);
});

test('Red-Team Regression: kid privilege escalation, polyglot/PDF exploits, state poisoning, and fail-closed guards are blocked', async () => {
  const {
    authorizeDocumentAccess,
    detectMimeFromMagicBytes,
    eraseFamilyDocuments,
    updatePrivateDocumentMetadata,
    validateAndStorePrivateDocument,
  } = await import('../server/documentVault.ts');
  const { canBootstrapPersonalFamilyId } = await import('../server/sessionSecurity.ts');
  const { sanitizeHttpUrl, sanitizeSyncPayload } = await import('../services/SecuritySanitizer.ts');
  const { sanitizeSnapshotForLocalStore } = await import('../services/StorageService.ts');
  const { useCapKidStore } = await import('../store/useCapKidStore.ts');

  // 1. Kid session sharing parent ownerUid must NOT delete or update vault docs
  const cleanPng = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01,
  ]);
  const upload = validateAndStorePrivateDocument({
    familyId: 'famille-redteam-test',
    ownerUid: 'uid-shared-parent',
    authorizedUids: ['uid-shared-parent'],
    claimedMimeType: 'image/png',
    claimedFileName: 'ordonnance.png',
    buffer: cleanPng,
  });
  assert.equal(upload.ok, true);
  if (!upload.ok) return;

  const kidDeleteOwnUid = authorizeDocumentAccess(
    upload.record.docId,
    'uid-shared-parent',
    'kid',
    'delete',
    'famille-redteam-test',
  );
  assert.equal(kidDeleteOwnUid.ok, false);
  if (!kidDeleteOwnUid.ok) assert.equal(kidDeleteOwnUid.status, 403);

  const kidUpdateOwnUid = authorizeDocumentAccess(
    upload.record.docId,
    'uid-shared-parent',
    'kid',
    'update',
    'famille-redteam-test',
  );
  assert.equal(kidUpdateOwnUid.ok, false);

  // 2. Renaming a vault file to .html must preserve stored MIME extension (.png)
  const renamed = updatePrivateDocumentMetadata(upload.record.docId, {
    displayName: 'payload.html',
  });
  assert.ok(renamed);
  assert.equal(renamed.displayName, 'payload.png');
  eraseFamilyDocuments('famille-redteam-test');

  // 3. Reject active PDF JavaScript/OpenAction payloads and PNG+script polyglots
  const activePdf = Buffer.from(
    '%PDF-1.7\n1 0 obj\n<< /Type /Catalog /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\nendobj',
    'utf8',
  );
  assert.equal(detectMimeFromMagicBytes(activePdf), null);

  const polyglotPng = Buffer.concat([cleanPng, Buffer.from('<script>alert(1)</script>', 'utf8')]);
  assert.equal(detectMimeFromMagicBytes(polyglotPng), null);

  // 4. Reject weak/reserved custom familyId claims
  assert.equal(canBootstrapPersonalFamilyId('admin', 'uid-attacker-1234'), false);
  assert.equal(canBootstrapPersonalFamilyId('short1', 'uid-attacker-1234'), false);

  // 5. Reject prototype pollution, SVG previews, invalid BLE UUIDs, and non-HTTP URLs
  const protoPayload = JSON.parse(
    JSON.stringify({ ...createInitialCapKidData(), extra: 1 }).replace(
      '"extra":1',
      '"__proto__":{"polluted":true}',
    ),
  );
  assert.equal(sanitizeSyncPayload(protoPayload), null);

  const baseData = createInitialCapKidData();
  const poisonedLocal = sanitizeSnapshotForLocalStore({
    ...baseData,
    inbox: [
      {
        id: 'xss1',
        type: 'Document',
        text: 'XSS test',
        timestamp: '10:00',
        read: false,
        mimeType: 'image/svg+xml',
        filePreviewUrl: 'data:image/svg+xml;base64,PHN2Zz48c2NyaXB0PmFsZXJ0KDEpPC9zY3JpcHQ+PC9zdmc+',
      },
    ],
    devices: [
      {
        id: 'dev-ssrf',
        name: 'Metadata',
        type: 'Wi-Fi',
        platform: 'Wi-Fi CapKid',
        connected: false,
        batteryPct: 100,
        transport: 'Wi-Fi',
        addressOrEndpoint: 'http://169.254.169.254/latest/meta-data/',
      },
    ],
  });
  assert.equal(poisonedLocal.inbox[0].filePreviewUrl, undefined);
  assert.equal(poisonedLocal.inbox[0].mimeType, undefined);
  assert.equal(poisonedLocal.devices[0].addressOrEndpoint, undefined);

  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeHttpUrl('https://user:pass@capkid.app'), null);
  assert.equal(sanitizeHttpUrl('https://capkid.app/install'), 'https://capkid.app/install');

  // 6. Store fail-closed behavior on skipBiometricSetup & child Bluetooth pairing
  useCapKidStore.setState({
    pendingProfileId: 'kid1',
    activeProfileId: null,
    authStep: 'biometric_setup',
  });
  useCapKidStore.getState().skipBiometricSetup();
  assert.equal(useCapKidStore.getState().authStep, 'welcome');
  assert.equal(useCapKidStore.getState().activeProfileId, null);

  useCapKidStore.setState({
    activeProfileId: 'kid1',
    authStep: 'active',
  });
  const kidPairRes = await useCapKidStore.getState().discoverAndPairBluetoothDevice('capkid');
  assert.equal(kidPairRes.connected, false);

  // 7. Server source checks for hardened session/proxy/artifact guards
  const fs = await import('node:fs');
  const path = await import('node:path');
  const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  assert.ok(serverSrc.includes("app.set('trust proxy', ['loopback', 'linklocal', 'uniquelocal'])"));
  assert.ok(serverSrc.includes("req.path.startsWith('/assets/aistudio/')"));
  assert.ok(serverSrc.includes("caller.role === 'kid' && role !== 'kid'"));
});






