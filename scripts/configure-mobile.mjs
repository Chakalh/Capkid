import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const IOS_REQUIRED_USAGE_KEYS = [
  [
    'NSBluetoothAlwaysUsageDescription',
    'CapKid utilise le Bluetooth BLE pour connecter le minuteur motorisé et le bracelet haptique de votre enfant.',
  ],
  [
    'NSBluetoothPeripheralUsageDescription',
    'CapKid communique en Bluetooth basse consommation avec les équipements CapKid.',
  ],
  [
    'NSFaceIDUsageDescription',
    'CapKid utilise Face ID / Touch ID pour protéger l’espace Parent par biométrie.',
  ],
  [
    'NSCameraUsageDescription',
    'CapKid utilise l’appareil photo pour scanner les QR Codes Wi-Fi de montre et importer des documents enfant.',
  ],
  [
    'NSLocalNetworkUsageDescription',
    'CapKid recherche votre montre connectée sur le réseau Wi-Fi local de la maison.',
  ],
];

export const ANDROID_REQUIRED_PERMISSIONS = [
  '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" />',
  '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
  '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
  '<uses-permission android:name="android.permission.USE_BIOMETRIC" />',
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  '<uses-permission android:name="android.permission.CAMERA" />',
];

function appendBeforePlistClose(plist, block) {
  const closePattern = /<\/dict>\s*<\/plist>/;
  if (!closePattern.test(plist)) {
    throw new Error('Format Info.plist invalide : balise </dict></plist> introuvable.');
  }
  return plist.replace(closePattern, `${block}\n</dict>\n</plist>`);
}

export function hardenIosInfoPlist(rawPlist) {
  let plist = rawPlist;

  for (const [key, value] of IOS_REQUIRED_USAGE_KEYS) {
    if (!plist.includes(`<key>${key}</key>`)) {
      plist = appendBeforePlistClose(plist, `\t<key>${key}</key>\n\t<string>${value}</string>`);
    }
  }

  if (!plist.includes('<key>UIBackgroundModes</key>')) {
    plist = appendBeforePlistClose(
      plist,
      `\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>bluetooth-central</string>\n\t\t<string>remote-notification</string>\n\t</array>`,
    );
  }

  // Enforce App Transport Security (block arbitrary cleartext HTTP)
  if (!plist.includes('<key>NSAppTransportSecurity</key>')) {
    plist = appendBeforePlistClose(
      plist,
      `\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsArbitraryLoads</key>\n\t\t<false/>\n\t</dict>`,
    );
  } else {
    plist = plist.replace(
      /(<key>NSAppTransportSecurity<\/key>\s*<dict>[\s\S]*?<key>NSAllowsArbitraryLoads<\/key>\s*)<true\s*\/>/,
      '$1<false/>',
    );
  }

  // Standard App Store encryption declaration (HTTPS/TLS + Apple Keychain only)
  if (!plist.includes('<key>ITSAppUsesNonExemptEncryption</key>')) {
    plist = appendBeforePlistClose(
      plist,
      `\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>`,
    );
  }

  return plist;
}

export function verifyIosInfoPlistSecurity(plist) {
  const checks = {
    hasFaceIdUsage: plist.includes('<key>NSFaceIDUsageDescription</key>'),
    hasBleUsage: plist.includes('<key>NSBluetoothAlwaysUsageDescription</key>'),
    hasAtsBlock: plist.includes('<key>NSAppTransportSecurity</key>'),
    disallowsArbitraryLoads:
      /<key>NSAppTransportSecurity<\/key>\s*<dict>[\s\S]*?<key>NSAllowsArbitraryLoads<\/key>\s*<false\s*\/>/.test(
        plist,
      ),
    hasExportCompliance: plist.includes('<key>ITSAppUsesNonExemptEncryption</key>'),
  };
  return {
    ok: Object.values(checks).every(Boolean),
    checks,
  };
}

export function hardenAndroidManifestXml(rawManifest) {
  let manifest = rawManifest;

  const missingPermissions = ANDROID_REQUIRED_PERMISSIONS.filter((perm) => !manifest.includes(perm));
  if (missingPermissions.length > 0) {
    manifest = manifest.replace(
      '<application',
      `${missingPermissions.map((p) => `    ${p}`).join('\n')}\n\n    <application`,
    );
  }

  // Harden <application> attributes: disable ADB/cloud backup and cleartext HTTP traffic
  manifest = manifest.replace(/<application([^>]*)>/, (_full, attrs) => {
    let nextAttrs = attrs;

    if (/android:allowBackup\s*=\s*"[^"]*"/.test(nextAttrs)) {
      nextAttrs = nextAttrs.replace(/android:allowBackup\s*=\s*"[^"]*"/, 'android:allowBackup="false"');
    } else {
      nextAttrs += '\n        android:allowBackup="false"';
    }

    if (/android:usesCleartextTraffic\s*=\s*"[^"]*"/.test(nextAttrs)) {
      nextAttrs = nextAttrs.replace(
        /android:usesCleartextTraffic\s*=\s*"[^"]*"/,
        'android:usesCleartextTraffic="false"',
      );
    } else {
      nextAttrs += '\n        android:usesCleartextTraffic="false"';
    }

    return `<application${nextAttrs}>`;
  });

  return manifest;
}

export function verifyAndroidManifestSecurity(manifest) {
  const checks = {
    disallowsBackup: /<application[^>]*android:allowBackup="false"/.test(manifest),
    disallowsCleartextTraffic: /<application[^>]*android:usesCleartextTraffic="false"/.test(manifest),
    hasBiometricPermission: manifest.includes('android.permission.USE_BIOMETRIC'),
    hasBlePermissions:
      manifest.includes('android.permission.BLUETOOTH_SCAN') &&
      manifest.includes('android.permission.BLUETOOTH_CONNECT'),
    hasCameraPermission: manifest.includes('android.permission.CAMERA'),
  };
  return {
    ok: Object.values(checks).every(Boolean),
    checks,
  };
}

function configureIosInfoPlist(root) {
  const plistPath = path.join(root, 'ios', 'App', 'App', 'Info.plist');
  if (!fs.existsSync(plistPath)) {
    console.log('[configure-mobile] ios/App/App/Info.plist introuvable — ignoré.');
    return;
  }

  const raw = fs.readFileSync(plistPath, 'utf8');
  const hardened = hardenIosInfoPlist(raw);
  const verification = verifyIosInfoPlistSecurity(hardened);
  if (!verification.ok) {
    throw new Error(`[configure-mobile] Échec de vérification sécurité iOS Info.plist : ${JSON.stringify(verification.checks)}`);
  }
  fs.writeFileSync(plistPath, hardened, 'utf8');
  console.log('[configure-mobile] Apple iOS Info.plist sécurisé et vérifié.');

  const appIcon1024 = path.join(
    root,
    'ios',
    'App',
    'App',
    'Assets.xcassets',
    'AppIcon.appiconset',
    'AppIcon-512@2x.png',
  );
  const srcIcon = path.join(root, 'public', 'apple-icon-1024.png');
  if (fs.existsSync(path.dirname(appIcon1024)) && fs.existsSync(srcIcon)) {
    const buf = fs.readFileSync(srcIcon);
    const isPng =
      buf.length >= 24 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47;
    const width = isPng ? buf.readUInt32BE(16) : 0;
    const height = isPng ? buf.readUInt32BE(20) : 0;
    if (width === 1024 && height === 1024) {
      fs.copyFileSync(srcIcon, appIcon1024);
      console.log('[configure-mobile] Icône Apple iOS 1024x1024 appliquée.');
    } else {
      console.warn(
        `[configure-mobile] public/apple-icon-1024.png ignorée (dimensions ${width}x${height} au lieu de 1024x1024).`,
      );
    }
  }
}

function configureAndroidManifest(root) {
  const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  if (!fs.existsSync(manifestPath)) {
    console.log('[configure-mobile] android AndroidManifest.xml introuvable — ignoré.');
    return;
  }

  const raw = fs.readFileSync(manifestPath, 'utf8');
  const hardened = hardenAndroidManifestXml(raw);
  const verification = verifyAndroidManifestSecurity(hardened);
  if (!verification.ok) {
    throw new Error(`[configure-mobile] Échec de vérification sécurité AndroidManifest.xml : ${JSON.stringify(verification.checks)}`);
  }
  fs.writeFileSync(manifestPath, hardened, 'utf8');
  console.log('[configure-mobile] AndroidManifest.xml sécurisé (allowBackup=false, cleartext=false) et vérifié.');
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const target = (process.argv[2] || 'all').toLowerCase();
  const root = process.cwd();
  if (target === 'ios' || target === 'apple' || target === 'all') {
    configureIosInfoPlist(root);
  }
  if (target === 'android' || target === 'all') {
    configureAndroidManifest(root);
  }
}
