import React from 'react';
import { Moon, Sun, Users } from 'lucide-react';
import { useCapKidStore } from '../store/useCapKidStore';
import { AuthService } from '../services/AuthService';

export const HardwareStatusBar: React.FC = () => {
  const activeProfileId = useCapKidStore((s) => s.activeProfileId);
  const parents = useCapKidStore((s) => s.parents);
  const kids = useCapKidStore((s) => s.kids);
  const ble = useCapKidStore((s) => s.ble);
  const theme = useCapKidStore((s) => s.settings.theme);
  const toggleTheme = useCapKidStore((s) => s.toggleTheme);
  const openProfileWelcome = useCapKidStore((s) => s.openProfileWelcome);

  const isParent = AuthService.isParentProfile(activeProfileId);
  const child = kids.find((k) => k.id === activeProfileId);
  const profileLabel = isParent
    ? `${parents[activeProfileId].avatar} ${parents[activeProfileId].name}`
    : `${child?.avatar ?? '🧒'} ${child?.name ?? 'Enfant'}`;

  const mm = String(Math.floor(ble.timerSeconds / 60)).padStart(2, '0');
  const ss = String(ble.timerSeconds % 60).padStart(2, '0');

  return (
    <header
      className={`shrink-0 border-b px-3 py-2.5 transition-colors ${
        isParent
          ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
          : 'border-sky-200 dark:border-sky-900/60 bg-sky-50/70 dark:bg-sky-950/30'
      }`}
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
            {profileLabel}
          </span>
          <span className="text-xs text-slate-400 dark:text-slate-500" aria-hidden="true">·</span>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            {isParent ? 'Espace Parent' : 'Espace Enfant'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isParent && (
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Passer en mode clair' : 'Passer en mode sombre'}
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-sky-500 transition-colors"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={openProfileWelcome}
            className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:border-teal-600 dark:hover:border-teal-400 transition-colors whitespace-nowrap shrink-0"
          >
            <Users className="h-3.5 w-3.5" />
            <span>Profils</span>
          </button>
        </div>
      </div>

      {/* Live hardware BLE states & telemetry (compact text-paired indicators) */}
      <div className="flex items-center justify-between gap-2 text-[10.5px] text-slate-600 dark:text-slate-300 border-t border-slate-200/70 dark:border-slate-800 pt-1.5">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <span className="flex items-center gap-1 whitespace-nowrap">
            <span className={`h-1.5 w-1.5 rounded-full ${ble.timerConnected ? 'bg-emerald-500' : 'bg-red-500'}`} />
            <span>Minuteur</span>
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <span className={`h-1.5 w-1.5 rounded-full ${ble.braceletConnected ? 'bg-orange-500' : 'bg-red-500'}`} />
            <span>Bracelet</span>
          </span>
          <span className="flex items-center gap-1 whitespace-nowrap">
            <span className={`h-1.5 w-1.5 rounded-full ${ble.watchConnected ? 'bg-sky-500' : 'bg-slate-400'}`} />
            <span>Montre</span>
          </span>
        </div>

        <div className="font-mono text-[10px] font-medium text-teal-700 dark:text-teal-400 tabular-nums whitespace-nowrap shrink-0">
          {mm}:{ss} · {ble.telemetry.voltageV.toFixed(2)}V · {ble.telemetry.currentMa}mA
        </div>
      </div>
    </header>
  );
};
