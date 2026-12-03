import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Edit3, Plus, Trash2, Vibrate } from 'lucide-react';
import { useCapKidStore } from '../../store/useCapKidStore';
import type { HapticSignatureId, RoutinePeriod } from '../../types/capkid';

export const ParentRoutinesTab: React.FC = () => {
  const routines = useCapKidStore((s) => s.routines);
  const vibConfigs = useCapKidStore((s) => s.vibConfigs);
  const addRoutineStep = useCapKidStore((s) => s.addRoutineStep);
  const updateRoutineStep = useCapKidStore((s) => s.updateRoutineStep);
  const moveRoutineStep = useCapKidStore((s) => s.moveRoutineStep);
  const deleteRoutineStep = useCapKidStore((s) => s.deleteRoutineStep);
  const renameVibSignature = useCapKidStore((s) => s.renameVibSignature);
  const triggerHapticTest = useCapKidStore((s) => s.triggerHapticTest);

  const [period, setPeriod] = useState<RoutinePeriod>('matin');
  const [newTitle, setNewTitle] = useState('');
  const [newTime, setNewTime] = useState('08:00');
  const [newDuration, setNewDuration] = useState(10);

  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editDuration, setEditDuration] = useState(5);

  const [vibDrafts, setVibDrafts] = useState<Record<HapticSignatureId, string>>({
    transition_douce: vibConfigs.transition_douce.label,
    fin_decompte: vibConfigs.fin_decompte.label,
    rappel_rdv: vibConfigs.rappel_rdv.label,
    urgent_parent: vibConfigs.urgent_parent.label,
  });

  const steps = routines[period] || [];

  const handleAddStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    addRoutineStep(period, newTitle, newTime, newDuration);
    setNewTitle('');
  };

  const startEdit = (stepId: string, title: string, targetTime: string, durationMinutes: number) => {
    setEditingStepId(stepId);
    setEditTitle(title);
    setEditTime(targetTime);
    setEditDuration(durationMinutes);
  };

  const saveEdit = (stepId: string) => {
    if (!editTitle.trim()) return;
    updateRoutineStep(period, stepId, {
      title: editTitle.trim(),
      targetTime: editTime,
      durationMinutes: editDuration,
    });
    setEditingStepId(null);
  };

  return (
    <div className="space-y-3">
      {/* Routines Manager */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Routines de l’enfant
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Synchronisées en direct avec « Mes routines »
            </p>
          </div>
        </div>

        {/* 3 Period Selector Buttons */}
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
                className={`min-h-[38px] rounded-lg px-2 text-[11px] font-bold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Steps List */}
        <div className="space-y-2">
          {steps.map((st, idx) => {
            const isEditing = editingStepId === st.id;
            return (
              <div
                key={st.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-2.5"
              >
                {isEditing ? (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
                    />
                    <div className="flex items-center gap-2">
                      <input
                        type="time"
                        value={editTime}
                        onChange={(e) => setEditTime(e.target.value)}
                        className="min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                      />
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={editDuration}
                        onChange={(e) => setEditDuration(Number(e.target.value))}
                        className="w-16 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                      />
                      <span className="text-[11px] text-slate-500">min</span>
                      <button
                        type="button"
                        onClick={() => saveEdit(st.id)}
                        className="ml-auto flex min-h-[38px] items-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-bold text-white"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>OK</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {idx + 1}. {st.title}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {st.targetTime} · {st.durationMinutes} min
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveRoutineStep(period, st.id, 'up')}
                        disabled={idx === 0}
                        aria-label="Monter l’étape"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveRoutineStep(period, st.id, 'down')}
                        disabled={idx === steps.length - 1}
                        aria-label="Descendre l’étape"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(st.id, st.title, st.targetTime, st.durationMinutes)}
                        aria-label={`Modifier ${st.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-teal-600"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteRoutineStep(period, st.id)}
                        aria-label={`Supprimer ${st.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:border-red-400 hover:text-red-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Add Step Form */}
        <form onSubmit={handleAddStep} className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-2.5">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Nouvelle étape (ex. Mettre ses chaussures)..."
            className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <input
              type="time"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 font-mono text-xs text-slate-900 dark:text-slate-100"
            />
            <input
              type="number"
              min={1}
              max={60}
              value={newDuration}
              onChange={(e) => setNewDuration(Number(e.target.value))}
              className="w-16 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 font-mono text-xs text-slate-900 dark:text-slate-100"
            />
            <span className="text-[11px] text-slate-500">min</span>
            <button
              type="submit"
              className="ml-auto flex min-h-[40px] items-center gap-1 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 px-3.5 text-xs font-bold text-white whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Ajouter</span>
            </button>
          </div>
        </form>
      </div>

      {/* DRV2605L Haptic Signature Customization */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Signatures vibratoires (DRV2605L)
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Renommez chaque motif haptique et testez-le sur le bracelet
          </p>
        </div>

        <div className="space-y-2">
          {(Object.keys(vibConfigs) as HapticSignatureId[]).map((id) => {
            const cfg = vibConfigs[id];
            return (
              <div key={id} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={vibDrafts[id]}
                  onChange={(e) =>
                    setVibDrafts((prev) => ({ ...prev, [id]: e.target.value }))
                  }
                  aria-label={`Nom du motif ${cfg.id}`}
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => triggerHapticTest(id)}
                  aria-label={`Tester vibration ${cfg.label}`}
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-orange-600 dark:text-orange-400 hover:border-orange-500"
                >
                  <Vibrate className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => renameVibSignature(id, vibDrafts[id])}
                  aria-label={`Enregistrer nom ${cfg.label}`}
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-teal-700 text-white hover:bg-teal-800"
                >
                  <Check className="h-4 w-4" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
