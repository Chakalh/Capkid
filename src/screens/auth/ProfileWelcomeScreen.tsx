import React from 'react';
import { ChevronRight, Sparkles } from 'lucide-react';
import { useCapKidStore } from '../../store/useCapKidStore';

export const ProfileWelcomeScreen: React.FC = () => {
  const parents = useCapKidStore((s) => s.parents);
  const kids = useCapKidStore((s) => s.kids);
  const selectProfile = useCapKidStore((s) => s.selectProfile);
  const simulateFirstTimeOAuthReset = useCapKidStore((s) => s.simulateFirstTimeOAuthReset);

  const anyParentVerified =
    parents.maman.firstLoginDone || parents.papa.firstLoginDone;
  const anyParentLocked = Boolean(
    parents.maman.pinLockedOut ||
      parents.papa.pinLockedOut ||
      (parents.maman.tempLockedUntilMs ?? 0) > Date.now() ||
      (parents.papa.tempLockedUntilMs ?? 0) > Date.now(),
  );

  return (
    <div className="flex flex-1 flex-col justify-between overflow-y-auto bg-white dark:bg-slate-900 p-4">
      <div>
        <div className="flex items-center justify-between gap-2 mb-4">
          <span className="text-xs font-bold text-teal-700 dark:text-teal-400">
            CapKid · Accueil familial
          </span>
          {!anyParentVerified && !anyParentLocked && (
            <button
              type="button"
              onClick={simulateFirstTimeOAuthReset}
              className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-600 transition-colors whitespace-nowrap"
            >
              <Sparkles className="h-3 w-3 text-teal-700 dark:text-teal-400" />
              <span>Tester 1ère connexion</span>
            </button>
          )}
        </div>

        <div className="text-center mb-5">
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-slate-50">
            Qui utilise CapKid ?
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {anyParentVerified
              ? 'Choisissez un profil Parent ou un compte Enfant'
              : 'Première utilisation : validez un profil Parent avec Google ou Apple'}
          </p>
        </div>

        <div className="mb-4">
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
            Parents
          </div>
          <div className="space-y-2">
            {(['maman', 'papa'] as const).map((role) => {
              const p = parents[role];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectProfile(p.id)}
                  className="flex min-h-[56px] w-full items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-left hover:border-orange-500 dark:hover:border-orange-400 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-2xl shrink-0">{p.avatar}</span>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {p.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {p.firstLoginDone
                          ? p.oauthEmail
                            ? `${p.oauthProvider} · ${p.oauthEmail}`
                            : `Code PIN actif · ${p.webAuthnCredentialId ? 'Biométrie reliée' : 'PIN'}`
                          : 'Validation Google / Apple requise'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-xs font-bold text-orange-600 dark:text-orange-400 shrink-0">
                    <span>{p.firstLoginDone ? 'Parent' : 'Valider'}</span>
                    <ChevronRight className="h-4 w-4" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
            Comptes Enfants ({kids.length})
          </div>
          <div className="space-y-2">
            {kids.map((kid) => (
              <button
                key={kid.id}
                type="button"
                onClick={() => selectProfile(kid.id)}
                className={`flex min-h-[56px] w-full items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 px-3.5 py-2.5 text-left transition-colors ${
                  anyParentVerified
                    ? 'hover:border-sky-500 dark:hover:border-sky-400'
                    : 'opacity-65'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="text-2xl shrink-0">{kid.avatar}</span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                      {kid.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {anyParentVerified
                        ? 'Déverrouillage par code PIN parent'
                        : 'Disponible après validation Google / Apple d’un parent'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 text-xs font-bold text-sky-600 dark:text-sky-400 shrink-0">
                  <span>Enfant</span>
                  <ChevronRight className="h-4 w-4" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="pt-4 text-center text-[11px] text-slate-400 dark:text-slate-500">
        Navigation gestuelle par balayage horizontal activée
      </p>
    </div>
  );
};
