import React, { useState } from 'react';
import { Calendar, Plus, Trash2 } from 'lucide-react';
import { SCHOOL_HOLIDAYS_2026_2027 } from '../../data/schoolHolidays';
import { useCapKidStore } from '../../store/useCapKidStore';
import type { HapticSignatureId } from '../../types/capkid';

export const ParentPlanningTab: React.FC = () => {
  const settings = useCapKidStore((s) => s.settings);
  const events = useCapKidStore((s) => s.events);
  const vibConfigs = useCapKidStore((s) => s.vibConfigs);
  const setCustodyParent = useCapKidStore((s) => s.setCustodyParent);
  const addEvent = useCapKidStore((s) => s.addEvent);
  const deleteEvent = useCapKidStore((s) => s.deleteEvent);

  const [title, setTitle] = useState('');
  const [date, setDate] = useState('2026-12-04');
  const [time, setTime] = useState('17:00');
  const [vibSignature, setVibSignature] = useState<HapticSignatureId>('rappel_rdv');

  const isAlternating = settings.familyMode === 'alternating';
  const relevantHolidays = SCHOOL_HOLIDAYS_2026_2027.filter(
    (h) => h.zone === 'Toutes zones' || h.zone === settings.schoolZone,
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addEvent({
      title: title.trim(),
      date,
      time,
      vibSignature,
    });
    setTitle('');
  };

  return (
    <div className="space-y-3">
      {/* Family Mode Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isAlternating
                ? `Garde alternée · ${settings.custodyParent} de garde`
                : 'Foyer commun · Ensemble'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isAlternating
                ? 'Alternance active entre les foyers'
                : 'Parents non séparés · Planning familial partagé'}
            </p>
          </div>
          <span className="text-[11px] font-bold text-teal-700 dark:text-teal-400 whitespace-nowrap">
            {settings.schoolZone}
          </span>
        </div>

        {isAlternating && (
          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-2.5">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Parent de garde actif :
            </span>
            <div className="flex items-center gap-1.5">
              {(['Maman', 'Papa'] as const).map((p) => {
                const active = settings.custodyParent === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setCustodyParent(p)}
                    className={`min-h-[36px] rounded-lg px-2.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-orange-600 text-white dark:bg-orange-500'
                        : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {p === 'Maman' ? '👩 Maman' : '👨 Papa'}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Appointments List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex items-center justify-between mb-2.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Rendez-vous &amp; Événements
          </h3>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {events.length} prévus
          </span>
        </div>

        <div className="space-y-2">
          {events.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aucun événement programmé.
            </p>
          ) : (
            events.map((ev) => (
              <div
                key={ev.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                    {ev.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {ev.date} · {ev.time} ·{' '}
                    <span className="font-sans font-semibold text-orange-600 dark:text-orange-400">
                      {vibConfigs[ev.vibSignature]?.label ?? ev.vibSignature}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteEvent(ev.id)}
                  aria-label={`Supprimer ${ev.title}`}
                  className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400 transition-colors shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Add Event Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
      >
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Ajouter un rendez-vous
        </h3>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Ex. Orthophoniste, Piscine, Réunion école..."
          className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-orange-500 focus:outline-none"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-orange-500 focus:outline-none"
          />
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-orange-500 focus:outline-none"
          />
        </div>
        <select
          value={vibSignature}
          onChange={(e) => setVibSignature(e.target.value as HapticSignatureId)}
          className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-orange-500 focus:outline-none"
        >
          {Object.values(vibConfigs).map((v) => (
            <option key={v.id} value={v.id}>
              Signature haptique : {v.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-600 px-4 text-xs font-bold text-white transition-colors"
        >
          <Plus className="h-4 w-4" />
          <span>Ajouter au planning</span>
        </button>
      </form>

      {/* Academic Holidays Integration */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex items-center gap-1.5 mb-2">
          <Calendar className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Vacances scolaires ({settings.schoolZone})
          </h3>
        </div>
        <div className="space-y-1.5">
          {relevantHolidays.map((h) => (
            <div
              key={h.id}
              className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 py-1.5 last:border-b-0 text-xs"
            >
              <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                {h.name}
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                {h.startDate.slice(5)} → {h.endDate.slice(5)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
