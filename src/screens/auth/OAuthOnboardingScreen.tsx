import React from 'react';
import { AlertCircle, ArrowLeft, Loader2, ShieldCheck } from 'lucide-react';
import { useCapKidStore } from '../../store/useCapKidStore';
import { AuthService } from '../../services/AuthService';

import { firebaseProjectId } from '../../services/firebase';

const GoogleIcon: React.FC = () => (
  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

const AppleIcon: React.FC = () => (
  <svg className="h-4 w-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43Zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45Z" />
  </svg>
);

export const OAuthOnboardingScreen: React.FC = () => {
  const pendingProfileId = useCapKidStore((s) => s.pendingProfileId);
  const parents = useCapKidStore((s) => s.parents);
  const oauthLoading = useCapKidStore((s) => s.oauthLoading);
  const oauthError = useCapKidStore((s) => s.oauthError);
  const openProfileWelcome = useCapKidStore((s) => s.openProfileWelcome);
  const signInFirstTimeOAuth = useCapKidStore((s) => s.signInFirstTimeOAuth);

  if (!AuthService.isParentProfile(pendingProfileId)) return null;
  const profile = parents[pendingProfileId];
  const isDomainError = Boolean(oauthError?.includes('Authorized domains'));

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
            className="mb-4 space-y-2 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{oauthError}</span>
            </div>
            {isDomainError && (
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
              <GoogleIcon />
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
              <AppleIcon />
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
