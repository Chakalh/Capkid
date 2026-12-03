import React, { useState } from 'react';
import { Pin, Send } from 'lucide-react';
import { useCapKidStore } from '../../store/useCapKidStore';

export const KidNoteMsgTab: React.FC = () => {
  const sendKidInboxItem = useCapKidStore((s) => s.sendKidInboxItem);
  const showToast = useCapKidStore((s) => s.showToast);

  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');

  const handlePinNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    sendKidInboxItem({ type: 'Note', text: note.trim() });
    setNote('');
    showToast('Note épinglée pour Maman & Papa');
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim()) return;
    sendKidInboxItem({ type: 'Message', text: message.trim() });
    setMessage('');
    showToast('Message envoyé aux parents');
  };

  return (
    <div className="space-y-3">
      <form
        onSubmit={handlePinNote}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
      >
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Poser une note pour les parents
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Mémo rapide épinglé dans l’espace Parent
          </p>
        </div>
        <textarea
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ex. Penser à ma tenue de sport demain..."
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
        />
        <button
          type="submit"
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 px-4 text-xs font-bold text-white transition-colors"
        >
          <Pin className="h-4 w-4" />
          <span>Poser la note</span>
        </button>
      </form>

      <form
        onSubmit={handleSendMessage}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
      >
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Envoyer un message direct
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Notification instantanée sur le téléphone et la montre
          </p>
        </div>
        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Ex. Je suis bien arrivé à la maison !"
          className="w-full min-h-[42px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-orange-500 focus:outline-none"
        />
        <button
          type="submit"
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-600 px-4 text-xs font-bold text-white transition-colors"
        >
          <Send className="h-4 w-4" />
          <span>Envoyer aux parents</span>
        </button>
      </form>
    </div>
  );
};
