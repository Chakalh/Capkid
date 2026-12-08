import React, { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Copy, Edit3, Plus, Trash2, UserPlus, Vibrate } from 'lucide-react';
import { useCapKidStore } from '../../store/useCapKidStore';
import type { HapticSignatureId, RoutinePeriod } from '../../types/capkid';

export const ParentRoutinesTab: React.FC = () => {
  const kids = useCapKidStore((s) => s.kids);
  const routines = useCapKidStore((s) => s.routines);
  const selectedRoutineKidId = useCapKidStore((s) => s.selectedRoutineKidId);
  const vibConfigs = useCapKidStore((s) => s.vibConfigs);

  const setSelectedRoutineKidId = useCapKidStore((s) => s.setSelectedRoutineKidId);
  const createKidAccount = useCapKidStore((s) => s.createKidAccount);
  const addRoutineStep = useCapKidStore((s) => s.addRoutineStep);
  const updateRoutineStep = useCapKidStore((s) => s.updateRoutineStep);
  const moveRoutineStep = useCapKidStore((s) => s.moveRoutineStep);
  const deleteRoutineStep = useCapKidStore((s) => s.deleteRoutineStep);
  const copyRoutineToKid = useCapKidStore((s) => s.copyRoutineToKid);
  const renameVibSignature = useCapKidStore((s) => s.renameVibSignature);
  const triggerHapticTest = useCapKidStore((s) => s.triggerHapticTest);

  const [period, setPeriod] = useState<RoutinePeriod>('matin');
  const [newTitle, setNewTitle] = useState('');
  const [newTime, setNewTime] = useState('08:00');
  const [newDuration, setNewDuration] = useState(10);

  const [showQuickAddKid, setShowQuickAddKid] = useState(false);
  const [newKidName, setNewKidName] = useState('');
  const [newKidPin, setNewKidPin] = useState('');
  const [newKidAvatar, setNewKidAvatar] = useState('👧');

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

  const primaryKidId = kids[0]?.id || 'kid1';
  const activeKid = kids.find((k) => k.id === selectedRoutineKidId) ?? kids[0];
  const activeKidId = activeKid?.id || primaryKidId;

  const periodSteps = routines[period] || [];
  const steps = periodSteps.filter((st) => (st.kidId || primaryKidId) === activeKidId);

  const templateSourceKid = kids.find(
    (k) =>
      k.id !== activeKidId &&
      periodSteps.some((st) => (st.kidId || primaryKidId) === k.id),
  );

  const handleAddStep = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    addRoutineStep(period, newTitle, newTime, newDuration, activeKidId);
    setNewTitle('');
  };

  const handleQuickCreateKid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await createKidAccount(newKidName, newKidPin, newKidAvatar)) {
      const latestKids = useCapKidStore.getState().kids;
      const created = latestKids[latestKids.length - 1];
      if (created) {
        setSelectedRoutineKidId(created.id);
      }
      setNewKidName('');
      setNewKidPin('');
      setShowQuickAddKid(false);
    }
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
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Routines de {activeKid?.name ?? 'l’enfant'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Synchronisées en direct avec son espace « Mes routines »
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowQuickAddKid((v) => !v)}
            className="flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-600 whitespace-nowrap"
          >
            <UserPlus className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
            <span>+ Enfant</span>
          </button>
        </div>

        {/* Child Selector */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Enfant concerné par la routine
          </div>
          <div className="flex flex-wrap gap-1.5">
            {kids.map((kid) => {
              const selected = kid.id === activeKidId;
              const stepCount = periodSteps.filter((st) => (st.kidId || primaryKidId) === kid.id).length;
              return (
                <button
                  key={kid.id}
                  type="button"
                  onClick={() => {
                    setSelectedRoutineKidId(kid.id);
                    setEditingStepId(null);
                  }}
                  className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors whitespace-nowrap ${
                    selected
                      ? 'border-teal-700 dark:border-teal-500 bg-teal-700 dark:bg-teal-600 text-white shadow-sm'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-teal-500'
                  }`}
                >
                  <span>{kid.avatar}</span>
                  <span>{kid.name}</span>
                  <span
                    className={`font-mono text-[10.5px] tabular-nums ${
                      selected ? 'text-teal-100' : 'text-slate-400 dark:text-slate-400'
                    }`}
                  >
                    ({stepCount})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Optional Quick-Add Child Form */}
        {showQuickAddKid && (
          <form
            onSubmit={handleQuickCreateKid}
            className="rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/50 dark:bg-teal-950/30 p-3 space-y-2"
          >
            <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
              Ajouter un enfant à la famille
            </div>
            <div className="flex flex-wrap gap-1.5">
              {['🧒', '👧', '👦', '🧑', '🦊', '🐼'].map((av) => (
                <button
                  key={av}
                  type="button"
                  onClick={() => setNewKidAvatar(av)}
                  className={`flex h-9 w-9 items-center justify-center rounded-lg border text-base ${
                    newKidAvatar === av
                      ? 'border-teal-700 bg-white dark:bg-slate-900 shadow-sm'
                      : 'border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-800'
                  }`}
                >
                  {av}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newKidName}
                onChange={(e) => setNewKidName(e.target.value)}
                placeholder="Prénom (ex. Emma)"
                className="flex-1 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-medium text-slate-900 dark:text-slate-100"
              />
              <input
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={4}
                value={newKidPin}
                onChange={(e) => setNewKidPin(e.target.value.replace(/\D/g, ''))}
                placeholder="PIN (4)"
                aria-label="Code PIN à 4 chiffres"
                className="w-24 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-center font-mono text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="submit"
                className="min-h-[40px] rounded-xl bg-teal-700 hover:bg-teal-800 px-3 text-xs font-bold text-white whitespace-nowrap"
              >
                Créer
              </button>
            </div>
          </form>
        )}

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
          {steps.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 text-center space-y-2">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Aucune étape enregistrée pour {activeKid?.name ?? 'cet enfant'} sur ce créneau.
              </p>
              {templateSourceKid && (
                <button
                  type="button"
                  onClick={() => copyRoutineToKid(templateSourceKid.id, activeKidId, period)}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-teal-700/30 dark:border-teal-500/30 bg-teal-50 dark:bg-teal-950/50 px-3 text-xs font-bold text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copier la routine de {templateSourceKid.name}</span>
                </button>
              )}
            </div>
          ) : (
            steps.map((st, idx) => {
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
            })
          )}
        </div>

        {/* Add Step Form */}
        <form onSubmit={handleAddStep} className="space-y-2 border-t border-slate-200 dark:border-slate-800 pt-2.5">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder={`Nouvelle étape pour ${activeKid?.name ?? 'l’enfant'} (ex. Mettre ses chaussures)...`}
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

      {/* Haptic Vibration Signatures Customization */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Vibrations du bracelet
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Personnalisez chaque vibration et testez-la sur le bracelet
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
