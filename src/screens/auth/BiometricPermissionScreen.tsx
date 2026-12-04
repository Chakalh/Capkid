import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Fingerprint,
  Loader2,
  ScanFace,
  ShieldCheck,
} from 'lucide-react';
import { AuthService } from '../../services/AuthService';
import {
  WebAuthnBiometricService,
  type BiometricCapability,
} from '../../services/WebAuthnBiometricService';
import { useCapKidStore } from '../../store/useCapKidStore';

export const BiometricPermissionScreen: React.FC = () => {
  const pendingProfileId = useCapKidStore((s) => s.pendingProfileId);
  const parents = useCapKidStore((s) => s.parents);
  const authorizeBiometricAfterOAuth = useCapKidStore(
    (s) => s.authorizeBiometricAfterOAuth,
  );
  const skipBiometricSetup = useCapKidStore((s) => s.skipBiometricSetup);

  const [capability, setCapability] = useState<BiometricCapability | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void WebAuthnBiometricService.checkCapability().then((cap) => {
      if (active) setCapability(cap);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!AuthService.isParentProfile(pendingProfileId)) return null;
  const profile = parents[pendingProfileId];

  const handleAuthorize = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await authorizeBiometricAfterOAuth();
      if (!res.success && res.reason) {
        setErrorMsg(res.reason);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col justify-between overflow-y-auto bg-white dark:bg-slate-900 p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{profile.oauthProvider || 'Compte'} validé</span>
          </span>
          <span className="flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Biométrie appareil</span>
          </span>
        </div>

        <div className="my-6 text-center">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center gap-1 rounded-2xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300">
            <Fingerprint className="h-6 w-6" />
            <ScanFace className="h-5 w-5" />
          </div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">
            Autoriser l’empreinte ou la reconnaissance faciale
          </h2>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 max-w-[310px] mx-auto leading-relaxed">
            Souhaitez-vous autoriser <strong>CapKid</strong> et votre téléphone à utiliser votre lecteur d’empreintes ou votre reconnaissance faciale pour déverrouiller le profil de{' '}
            <strong>{profile.name}</strong> ?
          </p>
        </div>

        {capability && (
          <div
            className={`mb-4 rounded-xl border p-3 text-xs ${
              capability.platformAuthenticatorAvailable && !capability.inIframe
                ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                : 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
            }`}
          >
            {capability.platformAuthenticatorAvailable && !capability.inIframe
              ? 'Capteur biométrique détecté sur cet appareil. Appuyez ci-dessous pour confirmer l’autorisation auprès du téléphone.'
              : capability.reason ||
                'Capteur biométrique non disponible dans ce contexte.'}
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleAuthorize()}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 px-4 text-xs font-bold text-white shadow-sm transition-colors"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Fingerprint className="h-4 w-4" />
            )}
            <span>
              {loading
                ? 'En attente de validation du téléphone...'
                : 'Autoriser empreinte / reconnaissance faciale'}
            </span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={skipBiometricSetup}
            className="flex min-h-[44px] w-full items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors"
          >
            Continuer uniquement avec le code PIN ({profile.pin})
          </button>
        </div>
      </div>

      <p className="pt-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
        {profile.oauthEmail
          ? `Connecté en tant que ${profile.oauthEmail}`
          : 'Authentification Google / Apple validée'}
      </p>
    </div>
  );
};
