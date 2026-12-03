import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useCapKidStore } from '../../store/useCapKidStore';

export const KidSchoolTab: React.FC = () => {
  const kidActivities = useCapKidStore((s) => s.kidActivities);
  const addKidActivity = useCapKidStore((s) => s.addKidActivity);

  const [title, setTitle] = useState('');
  const [slot, setSlot] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    addKidActivity(title, slot || 'Ajouté par l’enfant');
    setTitle('');
    setSlot('');
  };

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Mon planning école &amp; activités
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Ajouter une activité prévient automatiquement Maman et Papa
          </p>
        </div>

        <div className="space-y-2">
          {kidActivities.map((act) => (
            <div
              key={act.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5"
            >
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                {act.title}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {act.slot}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-2.5">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Activité (ex. Club échecs, Judo)..."
            className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={slot}
              onChange={(e) => setSlot(e.target.value)}
              placeholder="Horaire (ex. Jeudi 16h30)"
              className="flex-1 min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
            />
            <button
              type="submit"
              className="flex min-h-[42px] items-center gap-1 rounded-xl bg-sky-600 hover:bg-sky-700 px-3.5 text-xs font-bold text-white whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Ajouter</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
