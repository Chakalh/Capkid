import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  QrCode,
  Share,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

function getDefaultAndroidUrl(): string {
  if (typeof window === 'undefined') return 'https://localhost:3000';
  return window.location.origin;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [targetUrl, setTargetUrl] = useState<string>(getDefaultAndroidUrl);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedApkCmd, setCopiedApkCmd] = useState(false);

  useEffect(() => {
    if (!showGuide || !targetUrl.trim()) return;
    let cancelled = false;
    void QRCode.toDataURL(targetUrl.trim(), {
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
  }, [showGuide, targetUrl]);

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
    try {
      await navigator.clipboard?.writeText(targetUrl.trim());
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const bubblewrapCmd = `npx @bubblewrap/cli init --manifest="${targetUrl.replace(/\/$/, '')}/manifest.webmanifest" && npx @bubblewrap/cli build`;

  const handleCopyApkCmd = async () => {
    try {
      await navigator.clipboard?.writeText(bubblewrapCmd);
      setCopiedApkCmd(true);
      setTimeout(() => setCopiedApkCmd(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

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
        <span>
          {compact
            ? 'Installer'
            : isInstallable
              ? isAndroid
                ? 'Installer sur Android'
                : "Installer l’app"
              : 'Installer sur Android'}
        </span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Installer CapKid sur votre appareil Android"
        >
          <div className="capkid-scroll max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/70 text-teal-700 dark:text-teal-300">
                  <Smartphone className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Installer CapKid sur Android
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    WebAPK installable sans Play Store · Bluetooth BLE &amp; mode hors-ligne actifs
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

            <div className="mt-4 space-y-3 text-xs text-slate-700 dark:text-slate-300">
              {isInIframe && (
                <div className="rounded-xl border border-orange-200 dark:border-orange-900 bg-orange-50 dark:bg-orange-950/40 p-3 space-y-2">
                  <p className="font-semibold text-orange-900 dark:text-orange-200">
                    Si vous êtes déjà sur Android, ouvrez CapKid hors de l’aperçu intégré pour déclencher l’installation en 1 clic :
                  </p>
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 px-3 text-xs font-bold text-white transition-colors whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Ouvrir dans Chrome</span>
                  </a>
                </div>
              )}

              {/* QR Code for scanning from desktop directly onto Android phone */}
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
                          <span className="font-mono">ais-pre-*</span> (même en mode Share Public) passent par la passerelle AI Studio et bloquent sur téléphone. Pour installer CapKid sur Android : utilisez{' '}
                          <strong>Publish</strong> (avec compte facturation Cloud) ou gratuitement sans carte bancaire via{' '}
                          <strong>GitHub → Vercel / Netlify</strong> (<span className="font-mono">npm run build</span> → <span className="font-mono">dist</span>), puis collez l’URL ci-dessous.
                        </p>
                      </div>
                    )}

                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    {qrDataUrl ? (
                      <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
                        <img
                          src={qrDataUrl}
                          alt="QR Code d'installation Android CapKid"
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
                        1. URL déployée &amp; QR Code Android
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Une fois l’app déployée sur Cloud Run (ou Firebase Hosting), collez l’URL publique ici et scannez le QR Code avec votre téléphone Android.
                      </p>
                      <div className="flex gap-1.5">
                        <input
                          type="url"
                          value={targetUrl}
                          onChange={(e) => setTargetUrl(e.target.value)}
                          aria-label="URL Android à encoder en QR Code"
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

              {/* Step-by-step on Android Chrome */}
              {!isIOS && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {isAndroid ? 'Installation directe sur votre Android (Chrome)' : '2. Sur votre téléphone Android (Chrome)'}
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px]">
                    <li>Ouvrez le lien ci-dessus dans <strong>Google Chrome</strong> sur Android.</li>
                    <li>Appuyez sur <strong>Installer sur Android</strong> en haut de l’écran ou sur le menu Chrome <strong>(⋮) → Installer l’application</strong>.</li>
                    <li>Android génère et installe l’icône native <strong>CapKid</strong> (WebAPK) avec lancement plein écran, mode hors-ligne et Bluetooth BLE direct vers le minuteur.</li>
                  </ol>
                </div>
              )}

              {/* iOS Safari fallback if opened on iPhone */}
              {isIOS && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1.5">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
                    <Share className="h-3.5 w-3.5 text-sky-600" />
                    <span>Sur iPhone / iPad (Safari)</span>
                  </div>
                  <ol className="list-decimal pl-4 space-y-1 text-[11px]">
                    <li>Appuyez sur le bouton <strong>Partager</strong> dans la barre Safari.</li>
                    <li>Faites défiler et touchez <strong>Sur l’écran d’accueil</strong>.</li>
                    <li>Validez sur <strong>Ajouter</strong>.</li>
                  </ol>
                </div>
              )}

              {/* Optional .APK packaging command via Bubblewrap TWA */}
              <details className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <summary className="cursor-pointer font-bold text-slate-800 dark:text-slate-200">
                  Option développeur : compiler un fichier .APK Android (Bubblewrap TWA)
                </summary>
                <div className="mt-2 space-y-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <p>
                    Si vous souhaitez un fichier <span className="font-mono">.apk</span> ou <span className="font-mono">.aab</span> signé à partager manuellement, exécutez sur votre PC (avec JDK + Android SDK) :
                  </p>
                  <div className="flex items-center gap-2">
                    <pre className="flex-1 overflow-x-auto rounded-lg bg-slate-950 p-2 font-mono text-[10px] text-slate-200">
                      {bubblewrapCmd}
                    </pre>
                    <button
                      type="button"
                      onClick={() => void handleCopyApkCmd()}
                      className="flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 text-[10.5px] font-bold whitespace-nowrap"
                    >
                      {copiedApkCmd ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedApkCmd ? 'Copié' : 'Copier'}</span>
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
