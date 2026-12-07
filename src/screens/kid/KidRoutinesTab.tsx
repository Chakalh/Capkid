import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { useCapKidStore } from '../../store/useCapKidStore';
import type { RoutinePeriod } from '../../types/capkid';

export const KidRoutinesTab: React.FC = () => {
  const kids = useCapKidStore((s) => s.kids);
  const activeProfileId = useCapKidStore((s) => s.activeProfileId);
  const routines = useCapKidStore((s) => s.routines);
  const toggleKidRoutineStep = useCapKidStore((s) => s.toggleKidRoutineStep);

  const [period, setPeriod] = useState<RoutinePeriod>('matin');

  const primaryKidId = kids[0]?.id || 'kid1';
  const activeKid = kids.find((k) => k.id === activeProfileId) ?? kids[0];
  const activeKidId = activeKid?.id || primaryKidId;

  const steps = (routines[period] || []).filter(
    (st) => (st.kidId || primaryKidId) === activeKidId,
  );
  const doneCount = steps.filter((s) => s.done).length;
  const pct = steps.length > 0 ? Math.round((doneCount / steps.length) * 100) : 0;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Mes routines · {activeKid?.avatar} {activeKid?.name ?? 'Enfant'}
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Programmées par Maman &amp; Papa
          </p>
        </div>

        {/* 3 Period Selector */}
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          {[
            { id: 'matin' as const, label: '☀️ Matin' },
            { id: 'apres_ecole' as const, label: '🎒 Après école' },
            { id: 'soir' as const, label: '🌙 Soir' },
          ].map((p) => {
            const active = period === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`min-h-[40px] rounded-lg px-2 text-[11px] font-bold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Visual Progress Bar */}
        <div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
            <span>{doneCount} / {steps.length} terminées</span>
            <span className="font-mono text-sky-600 dark:text-sky-400">{pct}%</span>
          </div>
        </div>

        {/* Tactile Validation Cards */}
        <div className="space-y-2">
          {steps.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aucune étape pour ce moment de la journée.
            </p>
          ) : (
            steps.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => toggleKidRoutineStep(period, st.id)}
                className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-2xl border p-3 text-left transition-colors ${
                  st.done
                    ? 'border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 hover:border-sky-400'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                      st.done
                        ? 'border-emerald-500 bg-emerald-500 text-white'
                        : 'border-sky-500 dark:border-sky-400 bg-white dark:bg-slate-900 text-transparent'
                    }`}
                  >
                    <Check className="h-4 w-4 stroke-[3]" />
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-bold truncate ${
                        st.done
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {st.title}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {st.targetTime} · {st.durationMinutes} min
                    </div>
                  </div>
                </div>
                <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400 tabular-nums shrink-0">
                  {st.durationMinutes}m
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
