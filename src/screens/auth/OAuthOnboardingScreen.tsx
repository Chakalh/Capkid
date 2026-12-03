import React from 'react';
import { AlertCircle, ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import { useCapKidStore } from '../../store/useCapKidStore';
import { AuthService } from '../../services/AuthService';

export const OAuthOnboardingScreen: React.FC = () => {
  const pendingProfileId = useCapKidStore((s) => s.pendingProfileId);
  const parents = useCapKidStore((s) => s.parents);
  const oauthLoading = useCapKidStore((s) => s.oauthLoading);
  const oauthError = useCapKidStore((s) => s.oauthError);
  const openProfileWelcome = useCapKidStore((s) => s.openProfileWelcome);
  const signInFirstTimeOAuth = useCapKidStore((s) => s.signInFirstTimeOAuth);

  if (!AuthService.isParentProfile(pendingProfileId)) return null;
  const profile = parents[pendingProfileId];

  return (
    <div className="flex flex-1 flex-col justify-between overflow-y-auto bg-white dark:bg-slate-900 p-4">
      <div>
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={openProfileWelcome}
            disabled={oauthLoading !== null}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-600 disabled:opacity-50 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Profils</span>
          </button>

          <span className="flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-400">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Firebase Auth</span>
          </span>
        </div>

        <div className="my-7 text-center">
          <div className="text-4xl mb-3">{profile.avatar}</div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">
            Première connexion — {profile.name}
          </h2>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-[290px] mx-auto">
            Authentification réelle requise via Google ou Apple pour lier votre espace familial CapKid.
          </p>
        </div>

        {oauthError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{oauthError}</span>
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            disabled={oauthLoading !== null}
            onClick={() => void signInFirstTimeOAuth('Google')}
            className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 text-xs font-bold text-slate-900 dark:text-slate-100 hover:border-teal-600 disabled:opacity-60 transition-colors"
          >
            {oauthLoading === 'Google' ? (
              <Loader2 className="h-4 w-4 animate-spin text-teal-700 dark:text-teal-400" />
            ) : (
              <span className="font-extrabold text-sm text-teal-700 dark:text-teal-400">G</span>
            )}
            <span>
              {oauthLoading === 'Google' ? 'Connexion Google en cours...' : 'Continuer avec Google'}
            </span>
          </button>

          <button
            type="button"
            disabled={oauthLoading !== null}
            onClick={() => void signInFirstTimeOAuth('Apple')}
            className="flex min-h-[48px] w-full items-center justify-center gap-2.5 rounded-xl bg-slate-900 dark:bg-white px-4 text-xs font-bold text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 transition-opacity"
          >
            {oauthLoading === 'Apple' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <span className="text-sm font-bold"></span>
            )}
            <span>
              {oauthLoading === 'Apple' ? 'Connexion Apple en cours...' : 'Continuer avec Apple'}
            </span>
          </button>
        </div>
      </div>

      <p className="pt-4 text-center text-[11px] text-slate-500 dark:text-slate-400">
        Une fois vérifié, les connexions suivantes utiliseront votre code PIN à 4 chiffres ou la biométrie.
      </p>
    </div>
  );
};
