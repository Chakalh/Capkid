import React, { useEffect } from 'react';
import { Compass } from 'lucide-react';
import { useCapKidStore } from '../../store/useCapKidStore';

export const SplashScreen: React.FC = () => {
  const splashVisible = useCapKidStore((s) => s.splashVisible);
  const dismissSplash = useCapKidStore((s) => s.dismissSplash);

  useEffect(() => {
    if (!splashVisible) return;
    const timer = setTimeout(() => {
      dismissSplash();
    }, 780);
    return () => clearTimeout(timer);
  }, [splashVisible, dismissSplash]);

  if (!splashVisible) return null;

  return (
    <div
      onClick={dismissSplash}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') dismissSplash();
      }}
      aria-label="Passer l’écran de démarrage CapKid"
      className="absolute inset-0 z-50 flex cursor-pointer flex-col items-center justify-center gap-3 bg-gradient-to-br from-teal-400 to-teal-800 p-6 text-center text-white"
    >
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/40 bg-white/15 backdrop-blur-sm">
        <Compass className="h-9 w-9 text-white" />
      </div>
      <div className="text-2xl font-extrabold tracking-tight">CapKid</div>
      <p className="text-xs font-medium text-teal-50/90">
        Repères temporels · Routines · Bracelet &amp; Montre
      </p>
      <div className="h-1.5 w-36 overflow-hidden rounded-full bg-white/25">
        <div className="h-full w-full rounded-full bg-white animate-splash-progress" />
      </div>
      <span className="mt-1 rounded-full border border-white/50 bg-slate-900/25 px-3.5 py-1 text-[11px] font-bold text-white">
        Continuer
      </span>
    </div>
  );
};
