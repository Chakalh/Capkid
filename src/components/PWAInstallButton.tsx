import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Bluetooth,
  Check,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  Laptop,
  QrCode,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { sanitizeHttpUrl } from '../services/SecuritySanitizer';

interface PWAInstallButtonProps {
  compact?: boolean;
}

type InstallPlatformTab = 'android' | 'apple';

function getDefaultDeployUrl(): string {
  if (typeof window === 'undefined') return 'https://localhost:3000';
  return window.location.origin;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isMac, isApple, isAndroid, isInIframe, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [platformTab, setPlatformTab] = useState<InstallPlatformTab>(() =>
    isApple && !isAndroid ? 'apple' : 'android',
  );
  const [targetUrl, setTargetUrl] = useState<string>(getDefaultDeployUrl);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedPkgCmd, setCopiedPkgCmd] = useState(false);

  useEffect(() => {
    if (isApple && !isAndroid) {
      setPlatformTab('apple');
    } else if (isAndroid) {
      setPlatformTab('android');
    }
  }, [isApple, isAndroid]);

  const safeTargetUrl = sanitizeHttpUrl(targetUrl);

  useEffect(() => {
    if (!showGuide || !safeTargetUrl) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    void QRCode.toDataURL(safeTargetUrl, {
      width: 176,
      margin: 1,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [showGuide, safeTargetUrl]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    if (!safeTargetUrl) return;
    try {
      await navigator.clipboard?.writeText(safeTargetUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const androidBuildCmd = `npm run build && npx cap add android && node scripts/configure-mobile.mjs android && npx cap sync android`;
  const appleBuildCmd = `npm run build && npx cap add ios && node scripts/configure-mobile.mjs ios && npx cap sync ios && npx cap open ios`;
  const activeBuildCmd = platformTab === 'apple' ? appleBuildCmd : androidBuildCmd;

  const handleCopyPkgCmd = async () => {
    try {
      await navigator.clipboard?.writeText(activeBuildCmd);
      setCopiedPkgCmd(true);
      setTimeout(() => setCopiedPkgCmd(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const buttonLabel = compact
    ? 'Installer'
    : isInstallable
      ? isAndroid
        ? 'Installer sur Android'
        : isMac
          ? 'Installer sur Mac'
          : "Installer l’app"
      : isIOS
        ? 'Installer sur Apple'
        : isMac
          ? 'Apple & Android'
          : 'Android & Apple';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          isInstallable
            ? 'flex min-h-[40px] items-center gap-2 rounded-xl bg-orange-600 hover:bg-orange-700 px-3.5 text-xs font-bold text-white shadow-sm transition-colors whitespace-nowrap shrink-0'
            : 'flex min-h-[40px] items-center gap-2 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/60 px-3.5 text-xs font-bold text-teal-800 dark:text-teal-300 transition-colors whitespace-nowrap shrink-0'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{buttonLabel}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Installer CapKid sur Android et Apple (iPhone, iPad, Mac)"
        >
          <div className="capkid-scroll max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Installer CapKid (Android &amp; Apple)
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Versions Web PWA, APK Android et IPA Apple iOS prêtes sur GitHub
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fermer"
                className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Platform Switcher: Android vs Apple */}
            <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => setPlatformTab('android')}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                  platformTab === 'android'
                    ? 'bg-white dark:bg-slate-900 text-teal-700 dark:text-teal-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Android</span>
              </button>
              <button
                type="button"
                onClick={() => setPlatformTab('apple')}
                className={`flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors ${
                  platformTab === 'apple'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Laptop className="h-3.5 w-3.5" />
                <span>Apple (iPhone · iPad · Mac)</span>
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs text-slate-700 dark:text-slate-300">
              {isInIframe && (
                <div className="rounded-xl border border-orange-200 dark:border-orange-900 bg-orange-50 dark:bg-orange-950/40 p-3 space-y-2">
                  <p className="font-semibold text-orange-900 dark:text-orange-200">
                    Ouvrez CapKid hors de l’aperçu intégré dans {platformTab === 'apple' ? 'Safari' : 'Chrome'} pour l’installer directement sur votre appareil :
                  </p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 px-3 text-xs font-bold text-white transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{platformTab === 'apple' ? 'Ouvrir dans Safari' : 'Ouvrir dans Chrome'}</span>
                  </a>
                </div>
              )}

              {/* QR Code for scanning from desktop directly onto Android or iPhone/iPad */}
              {!isAndroid && !isIOS && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3.5 space-y-3">
                  {typeof window !== 'undefined' &&
                    (window.location.origin.includes('ais-dev-') ||
                      window.location.origin.includes('ais-pre-')) && (
                      <div className="rounded-lg border border-orange-200 dark:border-orange-900 bg-orange-50 dark:bg-orange-950/40 p-2.5 text-[11px] text-orange-900 dark:text-orange-200 space-y-1">
                        <div className="font-bold">
                          Aperçu AI Studio détecté (lien interne non installable directement sur mobile)
                        </div>
                        <p>
                          Les liens <span className="font-mono">ais-dev-*</span> et{' '}
                          <span className="font-mono">ais-pre-*</span> passent par la passerelle AI Studio. Pour installer sur{' '}
                          <strong>Android</strong> ou <strong>iPhone / iPad</strong> : utilisez{' '}
                          <strong>Publish</strong> ou déployez gratuitement via{' '}
                          <strong>GitHub → Vercel / Netlify</strong> (<span className="font-mono">npm run build</span> →{' '}
                          <span className="font-mono">dist</span>), puis scannez le QR Code ci-dessous.
                        </p>
                      </div>
                    )}

                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    {qrDataUrl ? (
                      <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                        <img
                          src={qrDataUrl}
                          alt={`QR Code d'installation ${platformTab === 'apple' ? 'Apple iOS' : 'Android'} CapKid`}
                          className="h-36 w-36"
                        />
                      </div>
                    ) : (
                      <div className="flex h-36 w-36 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-400">
                        <QrCode className="h-8 w-8" />
                      </div>
                    )}

                    <div className="flex-1 space-y-2 min-w-0 w-full">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        1. URL publique &amp; QR Code ({platformTab === 'apple' ? 'iPhone / iPad' : 'Android'})
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Collez votre URL publique (Vercel, Netlify ou Cloud Run) puis scannez ce QR Code avec l’appareil photo de votre{' '}
                        {platformTab === 'apple' ? 'iPhone / iPad' : 'téléphone Android'}.
                      </p>
                      <div className="flex gap-1.5">
                        <input
                          type="url"
                          value={targetUrl}
                          onChange={(e) => setTargetUrl(e.target.value)}
                          aria-label="URL publique à encoder en QR Code"
                          className="flex-1 min-w-0 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono text-[10.5px] text-slate-800 dark:text-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCopyUrl()}
                          className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                        >
                          {copiedUrl ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                          <span>{copiedUrl ? 'Copié' : 'Copier'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Platform-specific installation instructions */}
              {platformTab === 'android' ? (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {isAndroid ? 'Installation directe sur votre Android (Chrome)' : '2. Sur téléphone ou tablette Android (Chrome)'}
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px]">
                    <li>Ouvrez le lien ci-dessus dans <strong>Google Chrome</strong> sur Android.</li>
                    <li>Appuyez sur <strong>Installer sur Android</strong> ou sur le menu Chrome <strong>(⋮) → Installer l’application</strong>.</li>
                    <li>Android installe l’icône native <strong>CapKid</strong> (WebAPK) avec lancement plein écran, mode hors-ligne, biométrie empreinte et Bluetooth BLE direct vers le minuteur.</li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
                      <Share className="h-3.5 w-3.5 text-sky-600" />
                      <span>2. Sur iPhone / iPad (Safari — Web App iOS)</span>
                    </div>
                    <ol className="list-decimal pl-4 space-y-1 text-[11px]">
                      <li>Ouvrez votre URL publique dans <strong>Safari</strong> sur iPhone ou iPad.</li>
                      <li>Touchez le bouton <strong>Partager</strong> (carré avec flèche vers le haut) dans la barre Safari.</li>
                      <li>Touchez <strong>Sur l’écran d’accueil → Ajouter</strong> : CapKid s’installe en plein écran avec Face ID / Touch ID, mode hors-ligne, notifications iOS (16.4+) et relais Wi-Fi Apple Watch.</li>
                    </ol>
                    <p className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <strong>Sur Mac (macOS Sonoma+) :</strong> dans Safari, cliquez sur <strong>Fichier → Ajouter au Dock…</strong>
                    </p>
                  </div>

                  <div className="rounded-xl border border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30 p-3 text-[11px] text-sky-950 dark:text-sky-200 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold">
                      <Bluetooth className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                      <span>Bluetooth BLE sur iPhone / iPad</span>
                    </div>
                    <p>
                      Apple Safari ne expose pas encore Web Bluetooth pour le minuteur physique : pour le BLE depuis un iPhone en version Web, ouvrez l’URL dans le navigateur gratuit <strong>Bluefy</strong> (App Store), ou installez la version native <strong>Apple iOS (.ipa)</strong> générée sur GitHub.
                    </p>
                  </div>
                </div>
              )}

              {/* GitHub Actions + Capacitor native packaging section */}
              <details className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <summary className="flex cursor-pointer items-center gap-1.5 font-bold text-slate-800 dark:text-slate-200">
                  <GitBranch className="h-3.5 w-3.5 text-teal-600 shrink-0" />
                  <span>
                    Versions GitHub : compiler {platformTab === 'apple' ? 'Apple iOS (.ipa / Xcode)' : 'Android (.apk / .aab)'}
                  </span>
                </summary>
                <div className="mt-2 space-y-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <p>
                    Le dépôt inclut <span className="font-mono">capacitor.config.ts</span> et le workflow{' '}
                    <span className="font-mono">.github/workflows/build-mobile.yml</span> qui génère automatiquement sur GitHub les paquets <strong>Android (.apk)</strong> et <strong>Apple iOS (.ipa)</strong> à chaque push ou via <em>Actions → Run workflow</em>.
                  </p>
                  <div className="flex items-center gap-2">
                    <pre className="flex-1 overflow-x-auto rounded-lg bg-slate-950 p-2 font-mono text-[10px] text-slate-200">
                      {activeBuildCmd}
                    </pre>
                    <button
                      type="button"
                      onClick={() => void handleCopyPkgCmd()}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 text-[10.5px] font-bold whitespace-nowrap"
                    >
                      {copiedPkgCmd ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedPkgCmd ? 'Copié' : 'Copier'}</span>
                    </button>
                  </div>
                </div>
              </details>
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 min-h-[42px] w-full rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors"
            >
              Fermer
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl border border-orange-500/40 bg-slate-900/95 px-3 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="h-3.5 w-3.5 text-orange-400 shrink-0" />
      <span>Mode hors-ligne — Données locales IndexedDB actives</span>
    </div>
  );
};
