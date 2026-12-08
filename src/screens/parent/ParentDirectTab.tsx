import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Check,
  Download,
  Eye,
  FileText,
  Loader2,
  Lock,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Vibrate,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { GraphicalTimerDial } from '../../components/GraphicalTimerDial';
import { BUZZER_PATTERN_LABELS } from '../../services/BleManagerService';
import { DocumentVaultService } from '../../services/DocumentVaultService';
import { isSafeImageDataUrl } from '../../services/SecuritySanitizer';
import { useCapKidStore } from '../../store/useCapKidStore';
import type { BuzzerPattern } from '../../types/capkid';

export const ParentDirectTab: React.FC = () => {
  const ble = useCapKidStore((s) => s.ble);
  const buzzerConfig = useCapKidStore((s) => s.buzzerConfig);
  const inbox = useCapKidStore((s) => s.inbox);
  const kids = useCapKidStore((s) => s.kids);
  const setTimerSeconds = useCapKidStore((s) => s.setTimerSeconds);
  const toggleTimerRunning = useCapKidStore((s) => s.toggleTimerRunning);
  const resetTimerZero = useCapKidStore((s) => s.resetTimerZero);
  const updateBuzzerConfig = useCapKidStore((s) => s.updateBuzzerConfig);
  const toggleBuzzerMute = useCapKidStore((s) => s.toggleBuzzerMute);
  const triggerTimerBuzzerTest = useCapKidStore((s) => s.triggerTimerBuzzerTest);
  const stopTimerBuzzer = useCapKidStore((s) => s.stopTimerBuzzer);
  const triggerHapticTest = useCapKidStore((s) => s.triggerHapticTest);
  const markInboxItemRead = useCapKidStore((s) => s.markInboxItemRead);
  const deleteInboxDocument = useCapKidStore((s) => s.deleteInboxDocument);
  const setParentTab = useCapKidStore((s) => s.setParentTab);
  const setSelectedDocKidId = useCapKidStore((s) => s.setSelectedDocKidId);
  const showToast = useCapKidStore((s) => s.showToast);

  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);
  const [blobPreviews, setBlobPreviews] = useState<Record<string, { url: string; mimeType: string }>>({});

  useEffect(() => {
    return () => {
      Object.values(blobPreviews).forEach((entry) => URL.revokeObjectURL(entry.url));
    };
  }, [blobPreviews]);

  const handleOpenSignedDoc = async (docId: string, fileName?: string, download = false) => {
    setLoadingDocId(docId);
    try {
      const res = await DocumentVaultService.fetchSignedBlobUrl(docId);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      if (download || res.mimeType === 'application/pdf') {
        const link = document.createElement('a');
        link.href = res.blobUrl;
        link.download = fileName || 'document-capkid';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(res.blobUrl), 3000);
        showToast('Document téléchargé via lien signé (60s)');
      } else {
        setBlobPreviews((prev) => {
          if (prev[docId]) URL.revokeObjectURL(prev[docId].url);
          return { ...prev, [docId]: { url: res.blobUrl, mimeType: res.mimeType } };
        });
      }
    } finally {
      setLoadingDocId(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Interactive Timer Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Cadran Minuteur CapKid
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Glissez la poignée orange (0 à 60 min)
            </p>
          </div>
          <span
            className={`text-xs font-bold ${
              ble.timerRunning
                ? 'text-orange-600 dark:text-orange-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {ble.timerRunning ? 'En cours' : 'Prêt'}
          </span>
        </div>

        <GraphicalTimerDial
          seconds={ble.timerSeconds}
          running={ble.timerRunning}
          onChangeSeconds={(sec) => setTimerSeconds(sec, false)}
        />

        {/* Quick Presets */}
        <div className="grid grid-cols-4 gap-1.5 mb-2.5">
          {[5, 10, 15, 30].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setTimerSeconds(m * 60, false)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs font-bold text-slate-800 dark:text-slate-100 hover:border-orange-500 transition-colors tabular-nums"
            >
              {m}m
            </button>
          ))}
        </div>

        {/* Real-time Controls */}
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <button
            type="button"
            onClick={toggleTimerRunning}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-orange-600 hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-600 px-3 text-xs font-bold text-white transition-colors whitespace-nowrap"
          >
            {ble.timerRunning ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span>{ble.timerRunning ? 'Pause' : 'Démarrer'}</span>
          </button>

          <button
            type="button"
            onClick={() => triggerHapticTest('rappel_rdv')}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-bold text-slate-800 dark:text-slate-100 hover:border-teal-600 transition-colors whitespace-nowrap"
          >
            <Vibrate className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <span>Vibrer</span>
          </button>

          <button
            type="button"
            onClick={resetTimerZero}
            aria-label="Remise à zéro"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-950/40 text-xs font-bold text-red-700 dark:text-red-400 hover:bg-red-100 transition-colors"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        </div>

        {/* Timer Buzzer Control Panel */}
        <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {buzzerConfig.enabled ? (
                <Volume2
                  className={`h-4 w-4 shrink-0 ${
                    ble.buzzerActive
                      ? 'text-orange-600 dark:text-orange-400 animate-pulse'
                      : 'text-teal-700 dark:text-teal-400'
                  }`}
                />
              ) : (
                <VolumeX className="h-4 w-4 shrink-0 text-slate-400" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  Buzzer du Minuteur
                </div>
                <div className="text-[10.5px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {ble.buzzerActive
                    ? 'Sonnerie en cours...'
                    : buzzerConfig.enabled
                      ? `${buzzerConfig.volumePct}% · ${BUZZER_PATTERN_LABELS[buzzerConfig.pattern]} · ${buzzerConfig.freqHz} Hz`
                      : 'Sourdine activée'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={toggleBuzzerMute}
                className={`min-h-[34px] rounded-lg px-2.5 text-[11px] font-bold transition-colors ${
                  buzzerConfig.enabled
                    ? 'bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                    : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                {buzzerConfig.enabled ? 'Actif' : 'Muet'}
              </button>
              {ble.buzzerActive ? (
                <button
                  type="button"
                  onClick={stopTimerBuzzer}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg bg-red-600 hover:bg-red-700 px-2.5 text-[11px] font-bold text-white"
                >
                  <Square className="h-3 w-3" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={triggerTimerBuzzerTest}
                  disabled={!buzzerConfig.enabled}
                  className="flex min-h-[34px] items-center gap-1 rounded-lg bg-orange-600 hover:bg-orange-700 disabled:opacity-50 px-2.5 text-[11px] font-bold text-white"
                >
                  <BellRing className="h-3 w-3" />
                  <span>Bipper</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
              <span>Volume buzzer</span>
              <span className="font-mono tabular-nums">{buzzerConfig.volumePct}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={buzzerConfig.volumePct}
              disabled={!buzzerConfig.enabled}
              onChange={(e) => updateBuzzerConfig({ volumePct: Number(e.target.value) })}
              aria-label="Volume du buzzer"
              className="w-full accent-orange-600 cursor-pointer disabled:opacity-50"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <div className="space-y-1">
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                Sonnerie
              </label>
              <select
                value={buzzerConfig.pattern}
                disabled={!buzzerConfig.enabled}
                onChange={(e) => updateBuzzerConfig({ pattern: e.target.value as BuzzerPattern })}
                className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-[11px] font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-50"
              >
                {(Object.keys(BUZZER_PATTERN_LABELS) as BuzzerPattern[]).map((key) => (
                  <option key={key} value={key}>
                    {BUZZER_PATTERN_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                Fréquence piézo
              </label>
              <select
                value={buzzerConfig.freqHz}
                disabled={!buzzerConfig.enabled}
                onChange={(e) => updateBuzzerConfig({ freqHz: Number(e.target.value) })}
                className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 font-mono text-[11px] font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-50"
              >
                <option value={2000}>2000 Hz (Doux)</option>
                <option value={2700}>2700 Hz (Standard)</option>
                <option value={3400}>3400 Hz (Aigu)</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 pt-0.5 cursor-pointer">
            <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
              Bipper automatiquement en fin de décompte
            </span>
            <input
              type="checkbox"
              checked={buzzerConfig.endOfTimerBeep}
              disabled={!buzzerConfig.enabled}
              onChange={(e) => updateBuzzerConfig({ endOfTimerBeep: e.target.checked })}
              className="h-4 w-4 rounded accent-teal-700"
            />
          </label>
        </div>
      </div>

      {/* Child Inbox Feed */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Boîte de réception Enfant
          </h3>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedDocKidId('all');
                setParentTab('docs');
              }}
              className="text-[11px] font-bold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              Docs par enfant →
            </button>
            <span className="font-mono text-xs font-bold text-sky-600 dark:text-sky-400 tabular-nums">
              {inbox.filter((i) => !i.read).length} non lu(s)
            </span>
          </div>
        </div>

        <div className="space-y-2">
          {inbox.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aucune note, message ou document reçu pour le moment.
            </p>
          ) : (
            inbox.map((item) => {
              const vaultPreview = item.vaultDocId ? blobPreviews[item.vaultDocId] : undefined;
              const isImage = item.mimeType?.startsWith('image/');
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-2.5 transition-colors ${
                    item.read
                      ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                      : 'border-sky-300 dark:border-sky-800 bg-sky-50/70 dark:bg-sky-950/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-sky-700 dark:text-sky-400">
                        <span>{item.type}</span>
                        {item.kidId && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-700 dark:text-slate-200">
                              {kids.find((k) => k.id === item.kidId)?.name || 'Enfant'}
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {item.timestamp}
                        </span>
                        {item.vaultDocId && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-teal-700 dark:text-teal-400">
                            <Lock className="h-2.5 w-2.5" />
                            <span>Coffre privé</span>
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5 break-words">
                        {item.text}
                      </div>
                      {item.fileName && (
                        <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                          <FileText className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                          <span className="truncate">{item.fileName}</span>
                          {item.fileSize && <span className="font-mono">({item.fileSize})</span>}
                        </div>
                      )}

                      {item.vaultDocId && (
                        <div className="mt-2 flex flex-wrap items-center gap-1.5">
                          {isImage && (
                            <button
                              type="button"
                              disabled={loadingDocId === item.vaultDocId}
                              onClick={() =>
                                void handleOpenSignedDoc(item.vaultDocId!, item.fileName, false)
                              }
                              className="flex min-h-[32px] items-center gap-1 rounded-lg border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300"
                            >
                              {loadingDocId === item.vaultDocId ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Eye className="h-3 w-3" />
                              )}
                              <span>Afficher (lien 60s)</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={loadingDocId === item.vaultDocId}
                            onClick={() =>
                              void handleOpenSignedDoc(item.vaultDocId!, item.fileName, true)
                            }
                            className="flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                          >
                            {loadingDocId === item.vaultDocId ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Download className="h-3 w-3" />
                            )}
                            <span>Télécharger</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteInboxDocument(item.id, item.vaultDocId)}
                            className="flex min-h-[32px] items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-red-600 dark:text-red-400"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Supprimer</span>
                          </button>
                        </div>
                      )}

                      {vaultPreview && (
                        <img
                          src={vaultPreview.url}
                          alt={item.fileName || 'Document enfant sécurisé'}
                          className="mt-2 max-h-32 rounded-lg border border-slate-200 dark:border-slate-700 object-cover"
                        />
                      )}
                      {!vaultPreview && isSafeImageDataUrl(item.filePreviewUrl) && (
                        <img
                          src={item.filePreviewUrl}
                          alt={item.fileName || 'Document enfant'}
                          referrerPolicy="no-referrer"
                          className="mt-2 max-h-28 rounded-lg border border-slate-200 dark:border-slate-700 object-cover"
                        />
                      )}
                    </div>

                    {!item.read && (
                      <button
                        type="button"
                        onClick={() => markInboxItemRead(item.id)}
                        aria-label="Marquer comme lu"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 text-sky-600 dark:text-sky-400 shrink-0"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
