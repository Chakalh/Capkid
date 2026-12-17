import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, Clock, Loader2, Lock, ShieldAlert } from 'lucide-react';
import { PinKeypad } from '../../components/PinKeypad';
import {
  AuthService,
  HARD_LOCK_TOTAL_FAILURES,
  MAX_PARENT_PIN_ATTEMPTS,
} from '../../services/AuthService';
import { firebaseProjectId } from '../../services/firebase';
import { useCapKidStore } from '../../store/useCapKidStore';

export const PinLockScreen: React.FC = () => {
  const pendingProfileId = useCapKidStore((s) => s.pendingProfileId);
  const parents = useCapKidStore((s) => s.parents);
  const kids = useCapKidStore((s) => s.kids);
  const oauthLoading = useCapKidStore((s) => s.oauthLoading);
  const oauthError = useCapKidStore((s) => s.oauthError);
  const openProfileWelcome = useCapKidStore((s) => s.openProfileWelcome);
  const unlockWithPin = useCapKidStore((s) => s.unlockWithPin);
  const unlockWithBiometric = useCapKidStore((s) => s.unlockWithBiometric);
  const unlockLockedOutParentWithOAuth = useCapKidStore((s) => s.unlockLockedOutParentWithOAuth);

  const [nowMs, setNowMs] = useState(() => Date.now());

  const isParent = AuthService.isParentProfile(pendingProfileId);
  const parent = isParent && pendingProfileId ? parents[pendingProfileId] : null;
  const kid = !isParent && pendingProfileId ? kids.find((k) => k.id === pendingProfileId) : null;

  const tempLockedUntilMs = isParent
    ? (parent?.tempLockedUntilMs ?? 0)
    : (kid?.tempLockedUntilMs ?? 0);
  const isTempLocked = Boolean(tempLockedUntilMs > nowMs);

  useEffect(() => {
    if (!isTempLocked) return;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [isTempLocked]);

  if (!pendingProfileId) return null;

  const totalFailures = parent?.totalFailedPinAttempts ?? parent?.failedPinAttempts ?? 0;
  const isLockedOut = Boolean(
    isParent && parent && (parent.pinLockedOut || totalFailures >= HARD_LOCK_TOTAL_FAILURES),
  );
  const cooldownExpired = Boolean(tempLockedUntilMs > 0 && tempLockedUntilMs <= nowMs);
  const effectiveConsecutive = cooldownExpired
    ? 0
    : isParent
      ? (parent?.failedPinAttempts ?? 0)
      : (kid?.failedPinAttempts ?? 0);
  const remaining = Math.max(0, MAX_PARENT_PIN_ATTEMPTS - effectiveConsecutive);

  const tempRemainSec = isTempLocked ? Math.max(1, Math.ceil((tempLockedUntilMs - nowMs) / 1000)) : 0;
  const tempMin = Math.floor(tempRemainSec / 60);
  const tempSec = String(tempRemainSec % 60).padStart(2, '0');

  const title = isParent
    ? `Déverrouiller ${parent?.name ?? 'Parent'}`
    : `Espace de ${kid?.name ?? 'Enfant'}`;
  const subtitle = isLockedOut
    ? 'Trop d’échecs : reconnexion complète Google ou Apple requise'
    : isTempLocked
      ? `Verrouillage temporaire actif (${tempMin}:${tempSec})`
      : isParent
        ? 'Code PIN à 4 chiffres ou biométrie'
        : 'Entrez le code PIN défini par vos parents';

  return (
    <div className="flex flex-1 flex-col justify-between overflow-y-auto bg-white dark:bg-slate-900 p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={openProfileWelcome}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-600 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Profils</span>
          </button>

          <span
            className={`flex items-center gap-1 text-xs font-bold ${
              isLockedOut
                ? 'text-red-600 dark:text-red-400'
                : isTempLocked
                  ? 'text-amber-600 dark:text-amber-400'
                  : isParent
                    ? 'text-orange-600 dark:text-orange-400'
                    : 'text-sky-600 dark:text-sky-400'
            }`}
          >
            {isLockedOut ? (
              <ShieldAlert className="h-3.5 w-3.5" />
            ) : isTempLocked ? (
              <Clock className="h-3.5 w-3.5" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            <span>
              {isLockedOut
                ? 'Reconnexion requise'
                : isTempLocked
                  ? 'Pause sécurité'
                  : isParent
                    ? 'Sécurité Parent'
                    : 'Accès Enfant'}
            </span>
          </span>
        </div>

        <div className="my-5 text-center">
          <div className="text-3xl mb-2">{isParent ? parent?.avatar : kid?.avatar ?? '🧒'}</div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          {isParent && !isLockedOut && !isTempLocked && parent && effectiveConsecutive > 0 && (
            <p className="mt-1.5 font-mono text-[11px] font-bold text-orange-600 dark:text-orange-400 tabular-nums">
              Essais restants avant pause 5 min : {remaining} / {MAX_PARENT_PIN_ATTEMPTS}
            </p>
          )}
        </div>

        {isLockedOut ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-300">
              Pour protéger le compte, le code PIN et la biométrie sont bloqués après trop de tentatives erronées. Reconnectez-vous avec Google ou Apple pour réinitialiser l’accès.
            </div>

            {oauthError && (
              <div
                role="alert"
                className="space-y-2 rounded-xl border border-red-300 dark:border-red-800 bg-white dark:bg-slate-950 p-3 text-xs text-red-700 dark:text-red-300"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{oauthError}</span>
                </div>
                {oauthError.includes('Authorized domains') && firebaseProjectId && (
                  <a
                    href={`https://console.firebase.google.com/project/${firebaseProjectId}/authentication/settings`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[34px] items-center rounded-lg bg-red-700 hover:bg-red-800 px-3 text-[11px] font-bold text-white transition-colors"
                  >
                    Ouvrir Firebase Authorized domains
                  </a>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={oauthLoading !== null}
              onClick={() => void unlockLockedOutParentWithOAuth('Google')}
              className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-xs font-bold text-slate-900 dark:text-slate-100 hover:border-teal-600 disabled:opacity-60 transition-colors"
            >
              {oauthLoading === 'Google' ? (
                <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
              ) : (
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                </svg>
              )}
              <span>Vérifier avec Google</span>
            </button>

            <button
              type="button"
              disabled={oauthLoading !== null}
              onClick={() => void unlockLockedOutParentWithOAuth('Apple')}
              className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-slate-900 dark:bg-white px-4 text-xs font-bold text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 transition-opacity"
            >
              {oauthLoading === 'Apple' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43Zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45Z" />
                </svg>
              )}
              <span>Vérifier avec Apple</span>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {isTempLocked && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-center text-xs font-semibold text-amber-800 dark:text-amber-300 tabular-nums">
                5 essais erronés : nouvel essai autorisé dans {tempMin}:{tempSec}.
              </div>
            )}
            <PinKeypad
              isParent={isParent}
              disabled={isTempLocked}
              biometricEnabled={parent?.biometricEnabled}
              biometricLinked={Boolean(parent?.webAuthnCredentialId)}
              onSubmitPin={unlockWithPin}
              onBiometric={(method) => unlockWithBiometric(method)}
            />
          </div>
        )}
      </div>

      <p className="pt-3 text-center text-[11px] text-slate-400 dark:text-slate-500">
        {isLockedOut
          ? parent?.oauthEmail
            ? `Compte attendu : ${parent.oauthEmail}`
            : 'Vérification Google / Apple requise'
          : isParent
            ? 'Pause 5 min après 5 erreurs · Reconnexion OAuth après 10 erreurs'
            : 'Code PIN chiffré géré depuis les paramètres Parents'}
      </p>
    </div>
  );
};
