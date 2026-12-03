import React from 'react';
import { AlertCircle, ArrowLeft, Loader2, Lock, ShieldAlert } from 'lucide-react';
import { PinKeypad } from '../../components/PinKeypad';
import { AuthService, MAX_PARENT_PIN_ATTEMPTS } from '../../services/AuthService';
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

  if (!pendingProfileId) return null;

  const isParent = AuthService.isParentProfile(pendingProfileId);
  const parent = isParent ? parents[pendingProfileId] : null;
  const kid = !isParent ? kids.find((k) => k.id === pendingProfileId) : null;

  const isLockedOut = Boolean(
    isParent && parent && (parent.pinLockedOut || parent.failedPinAttempts >= MAX_PARENT_PIN_ATTEMPTS),
  );
  const remaining = parent
    ? Math.max(0, MAX_PARENT_PIN_ATTEMPTS - parent.failedPinAttempts)
    : MAX_PARENT_PIN_ATTEMPTS;

  const title = isParent
    ? `Déverrouiller ${parent?.name ?? 'Parent'}`
    : `Espace de ${kid?.name ?? 'Enfant'}`;
  const subtitle = isLockedOut
    ? 'Profil bloqué après 5 essais PIN incorrects'
    : isParent
      ? 'Code PIN à 4 chiffres ou biométrie'
      : 'Entrez le code PIN verrouillé par vos parents';

  const handleQuickDemo = () => {
    const expected = isParent ? parent?.pin ?? '1234' : kid?.pin ?? '0000';
    unlockWithPin(expected);
  };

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
                : isParent
                  ? 'text-orange-600 dark:text-orange-400'
                  : 'text-sky-600 dark:text-sky-400'
            }`}
          >
            {isLockedOut ? <ShieldAlert className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            <span>
              {isLockedOut ? 'OAuth requis' : isParent ? 'Sécurité Parent' : 'Accès Enfant'}
            </span>
          </span>
        </div>

        <div className="my-5 text-center">
          <div className="text-3xl mb-2">{isParent ? parent?.avatar : kid?.avatar ?? '🧒'}</div>
          <h2 className="text-base font-extrabold text-slate-900 dark:text-slate-50">{title}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
          {isParent && !isLockedOut && parent && parent.failedPinAttempts > 0 && (
            <p className="mt-1.5 font-mono text-[11px] font-bold text-orange-600 dark:text-orange-400 tabular-nums">
              Essais restants avant blocage OAuth : {remaining} / {MAX_PARENT_PIN_ATTEMPTS}
            </p>
          )}
        </div>

        {isLockedOut ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-800 dark:text-red-300">
              Pour des raisons de sécurité, le clavier PIN local et la biométrie sont désactivés après 5 échecs. Confirmez votre identité avec Google ou Apple pour débloquer le profil.
            </div>

            {oauthError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-red-300 dark:border-red-800 bg-white dark:bg-slate-950 p-3 text-xs text-red-700 dark:text-red-300"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{oauthError}</span>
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
                <span className="font-extrabold text-sm text-teal-700 dark:text-teal-400">G</span>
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
                <span className="text-sm font-bold"></span>
              )}
              <span>Vérifier avec Apple</span>
            </button>
          </div>
        ) : (
          <PinKeypad
            isParent={isParent}
            biometricEnabled={parent?.biometricEnabled}
            onSubmitPin={unlockWithPin}
            onBiometric={(method) => void unlockWithBiometric(method)}
            onQuickDemoUnlock={handleQuickDemo}
          />
        )}
      </div>

      <p className="pt-3 text-center font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums">
        {isLockedOut
          ? parent?.oauthEmail
            ? `Compte attendu : ${parent.oauthEmail}`
            : 'Vérification Firebase Auth requise'
          : `Maman : ${parents.maman.pin} · Papa : ${parents.papa.pin} · Enfant : ${kids[0]?.pin ?? '0000'}`}
      </p>
    </div>
  );
};
