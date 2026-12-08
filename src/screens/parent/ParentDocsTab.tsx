import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Eye,
  FileText,
  FileUp,
  FolderOpen,
  Loader2,
  Lock,
  Paperclip,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DocumentVaultService } from '../../services/DocumentVaultService';
import {
  ALLOWED_DOC_MIME_TYPES,
  isSafeImageDataUrl,
  MAX_UPLOAD_BYTES,
} from '../../services/SecuritySanitizer';
import { useCapKidStore } from '../../store/useCapKidStore';

export const ParentDocsTab: React.FC = () => {
  const familyId = useCapKidStore((s) => s.settings.familyId);
  const kids = useCapKidStore((s) => s.kids);
  const inbox = useCapKidStore((s) => s.inbox);
  const selectedDocKidId = useCapKidStore((s) => s.selectedDocKidId);

  const setSelectedDocKidId = useCapKidStore((s) => s.setSelectedDocKidId);
  const addParentDocumentItem = useCapKidStore((s) => s.addParentDocumentItem);
  const reassignInboxDocumentKid = useCapKidStore((s) => s.reassignInboxDocumentKid);
  const renameInboxDocument = useCapKidStore((s) => s.renameInboxDocument);
  const deleteInboxDocument = useCapKidStore((s) => s.deleteInboxDocument);
  const syncPrivateVaultDocuments = useCapKidStore((s) => s.syncPrivateVaultDocuments);
  const showToast = useCapKidStore((s) => s.showToast);

  const primaryKidId = kids[0]?.id || 'kid1';
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [uploadKidId, setUploadKidId] = useState<string>(() =>
    selectedDocKidId !== 'all' ? selectedDocKidId : primaryKidId,
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docLabel, setDocLabel] = useState('');
  const [fileSizeLabel, setFileSizeLabel] = useState<string | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);
  const [blobPreviews, setBlobPreviews] = useState<
    Record<string, { url: string; mimeType: string }>
  >({});
  const [editingInboxId, setEditingInboxId] = useState<string | null>(null);
  const [editLabelDraft, setEditLabelDraft] = useState('');

  useEffect(() => {
    void syncPrivateVaultDocuments();
  }, [familyId, syncPrivateVaultDocuments]);

  useEffect(() => {
    if (selectedDocKidId !== 'all' && kids.some((k) => k.id === selectedDocKidId)) {
      setUploadKidId(selectedDocKidId);
    } else if (!kids.some((k) => k.id === uploadKidId)) {
      setUploadKidId(primaryKidId);
    }
  }, [selectedDocKidId, kids, primaryKidId, uploadKidId]);

  useEffect(() => {
    return () => {
      Object.values(blobPreviews).forEach((entry) => URL.revokeObjectURL(entry.url));
    };
  }, [blobPreviews]);

  const allDocuments = useMemo(
    () => inbox.filter((item) => item.type === 'Document' || Boolean(item.vaultDocId)),
    [inbox],
  );

  const filteredDocuments = useMemo(() => {
    if (selectedDocKidId === 'all') return allDocuments;
    return allDocuments.filter((doc) => (doc.kidId || primaryKidId) === selectedDocKidId);
  }, [allDocuments, selectedDocKidId, primaryKidId]);

  const countsByKid = useMemo(() => {
    const counts: Record<string, number> = {};
    kids.forEach((k) => {
      counts[k.id] = 0;
    });
    allDocuments.forEach((doc) => {
      const kId = doc.kidId || primaryKidId;
      counts[kId] = (counts[kId] || 0) + 1;
    });
    return counts;
  }, [allDocuments, kids, primaryKidId]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setUploadError(null);
    if (!file) return;
    if (!ALLOWED_DOC_MIME_TYPES.has(file.type)) {
      setUploadError('Format non supporté (accepté : PNG, JPG, WEBP, GIF ou PDF).');
      e.target.value = '';
      return;
    }
    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      setUploadError('Fichier trop volumineux (maximum 5 Mo).');
      e.target.value = '';
      return;
    }
    setSelectedFile(file);
    setDocLabel(file.name.slice(0, 120));
    setFileSizeLabel(`${Math.max(1, Math.round(file.size / 1024))} Ko`);
  };

  const handleParentUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);
    if (!selectedFile) {
      setUploadError('Sélectionnez une photo ou un PDF à ajouter pour cet enfant.');
      return;
    }

    setUploading(true);
    try {
      const targetKid = uploadKidId || primaryKidId;
      const res = await DocumentVaultService.uploadPrivateDocument({
        familyId,
        kidId: targetKid,
        file: selectedFile,
      });
      if (!res.ok) {
        setUploadError(res.error);
        showToast(res.error);
        return;
      }

      const finalLabel = docLabel.trim() || res.doc.displayName;
      addParentDocumentItem({
        kidId: targetKid,
        vaultDocId: res.doc.docId,
        mimeType: res.doc.mimeType,
        fileName: finalLabel,
        fileSize: fileSizeLabel || `${Math.max(1, Math.round(res.doc.sizeBytes / 1024))} Ko`,
        label: finalLabel,
      });

      setSelectedFile(null);
      setDocLabel('');
      setFileSizeLabel(undefined);
      if (fileInputRef.current) fileInputRef.current.value = '';
      showToast('Document enregistré dans le coffre privé de l’enfant');
    } finally {
      setUploading(false);
    }
  };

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

  const saveRename = async (inboxId: string, vaultDocId?: string) => {
    const ok = await renameInboxDocument(inboxId, editLabelDraft, vaultDocId);
    if (ok) {
      setEditingInboxId(null);
      setEditLabelDraft('');
    }
  };

  return (
    <div className="space-y-3">
      {/* Child Filter Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Documents par enfant
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Classez, consultez et partagez les justificatifs par enfant
            </p>
          </div>
          <span className="flex items-center gap-1 text-[10.5px] font-bold text-teal-700 dark:text-teal-400 shrink-0 tabular-nums">
            <Lock className="h-3 w-3" />
            <span>{allDocuments.length} fichier(s)</span>
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrer les documents par enfant">
          <button
            type="button"
            role="tab"
            aria-selected={selectedDocKidId === 'all'}
            onClick={() => setSelectedDocKidId('all')}
            className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
              selectedDocKidId === 'all'
                ? 'border-teal-700 dark:border-teal-500 bg-teal-700 dark:bg-teal-600 text-white shadow-sm'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-teal-500'
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Tous</span>
            <span
              className={`font-mono text-[10.5px] tabular-nums ${
                selectedDocKidId === 'all' ? 'text-teal-100' : 'text-slate-400'
              }`}
            >
              ({allDocuments.length})
            </span>
          </button>

          {kids.map((kid) => {
            const selected = selectedDocKidId === kid.id;
            return (
              <button
                key={kid.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setSelectedDocKidId(kid.id)}
                className={`flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  selected
                    ? 'border-teal-700 dark:border-teal-500 bg-teal-700 dark:bg-teal-600 text-white shadow-sm'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:border-teal-500'
                }`}
              >
                <span>{kid.avatar}</span>
                <span>{kid.name}</span>
                <span
                  className={`font-mono text-[10.5px] tabular-nums ${
                    selected ? 'text-teal-100' : 'text-slate-400'
                  }`}
                >
                  ({countsByKid[kid.id] ?? 0})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Add Document Form for Specific Child */}
      <form
        onSubmit={(e) => void handleParentUpload(e)}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
            Ajouter un document dans le coffre
          </h3>
          <select
            value={uploadKidId}
            onChange={(e) => setUploadKidId(e.target.value)}
            aria-label="Enfant concerné par le document"
            className="min-h-[36px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
          >
            {kids.map((k) => (
              <option key={k.id} value={k.id}>
                {k.avatar} {k.name}
              </option>
            ))}
          </select>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
          onChange={handleFileChange}
          className="hidden"
          id="parent-doc-file-input"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex min-h-[72px] w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-teal-300 dark:border-teal-800 bg-teal-50/40 dark:bg-teal-950/20 p-3 text-xs font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/40 transition-colors"
        >
          <FileUp className="h-4 w-4" />
          <span>{selectedFile ? 'Changer le fichier' : 'Choisir un PDF ou une image (max 5 Mo)'}</span>
          {fileSizeLabel && (
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
              {docLabel} ({fileSizeLabel})
            </span>
          )}
        </button>

        {uploadError && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-2.5 text-[11px] font-semibold text-red-700 dark:text-red-300"
          >
            {uploadError}
          </p>
        )}

        <div className="flex items-center gap-2">
          <Paperclip className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={docLabel}
            onChange={(e) => setDocLabel(e.target.value)}
            placeholder="Titre (ex. Carnet de santé, Attestation cantine)"
            className="flex-1 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-55 px-3.5 text-xs font-bold text-white transition-colors whitespace-nowrap shrink-0"
          >
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            <span>{uploading ? 'Envoi…' : 'Déposer'}</span>
          </button>
        </div>
      </form>

      {/* Filtered Document List */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
            {selectedDocKidId === 'all'
              ? 'Tous les documents familiaux'
              : `Dossier de ${kids.find((k) => k.id === selectedDocKidId)?.name ?? 'l’enfant'}`}
          </h3>
          <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            {filteredDocuments.length} élément(s)
          </span>
        </div>

        {filteredDocuments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
            Aucun document enregistré pour cette sélection.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredDocuments.map((doc) => {
              const assignedKidId = doc.kidId || primaryKidId;
              const assignedKid = kids.find((k) => k.id === assignedKidId) ?? kids[0];
              const vaultPreview = doc.vaultDocId ? blobPreviews[doc.vaultDocId] : undefined;
              const isImage = doc.mimeType?.startsWith('image/');
              const isEditing = editingInboxId === doc.id;

              return (
                <div key={doc.id} className="py-3 first:pt-1 last:pb-1 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-teal-700 dark:text-teal-400">
                          {assignedKid ? `${assignedKid.avatar} ${assignedKid.name}` : 'Enfant'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{doc.timestamp}</span>
                        {doc.fileSize && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">{doc.fileSize}</span>
                          </>
                        )}
                        {doc.vaultDocId && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 font-semibold text-slate-600 dark:text-slate-300">
                              <Lock className="h-2.5 w-2.5" />
                              <span>Coffre privé</span>
                            </span>
                          </>
                        )}
                      </div>

                      {isEditing ? (
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <input
                            type="text"
                            value={editLabelDraft}
                            onChange={(e) => setEditLabelDraft(e.target.value)}
                            aria-label="Nouveau libellé du document"
                            className="flex-1 min-h-[36px] rounded-lg border border-teal-400 bg-white dark:bg-slate-800 px-2.5 text-xs font-medium text-slate-900 dark:text-slate-100"
                          />
                          <button
                            type="button"
                            onClick={() => void saveRename(doc.id, doc.vaultDocId)}
                            aria-label="Enregistrer le nom"
                            className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-700 text-white"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingInboxId(null);
                              setEditLabelDraft('');
                            }}
                            aria-label="Annuler le renommage"
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                          <FileText className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400 shrink-0" />
                          <span className="truncate">{doc.fileName || doc.text}</span>
                        </div>
                      )}
                    </div>

                    {kids.length > 1 && (
                      <select
                        value={assignedKidId}
                        onChange={(e) =>
                          void reassignInboxDocumentKid(doc.id, e.target.value, doc.vaultDocId)
                        }
                        aria-label="Réaffecter à un enfant"
                        className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200 shrink-0"
                      >
                        {kids.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.avatar} {k.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {doc.vaultDocId && isImage && (
                      <button
                        type="button"
                        disabled={loadingDocId === doc.vaultDocId}
                        onClick={() =>
                          void handleOpenSignedDoc(doc.vaultDocId!, doc.fileName, false)
                        }
                        className="flex min-h-[36px] items-center gap-1 rounded-lg border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300"
                      >
                        {loadingDocId === doc.vaultDocId ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Eye className="h-3 w-3" />
                        )}
                        <span>Afficher (60s)</span>
                      </button>
                    )}

                    {doc.vaultDocId && (
                      <button
                        type="button"
                        disabled={loadingDocId === doc.vaultDocId}
                        onClick={() =>
                          void handleOpenSignedDoc(doc.vaultDocId!, doc.fileName, true)
                        }
                        className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                      >
                        {loadingDocId === doc.vaultDocId ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Download className="h-3 w-3" />
                        )}
                        <span>Télécharger</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setEditingInboxId(doc.id);
                        setEditLabelDraft(doc.fileName || doc.text);
                      }}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                    >
                      <Edit3 className="h-3 w-3" />
                      <span>Renommer</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void deleteInboxDocument(doc.id, doc.vaultDocId)}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>Supprimer</span>
                    </button>
                  </div>

                  {vaultPreview && (
                    <img
                      src={vaultPreview.url}
                      alt={doc.fileName || 'Document enfant sécurisé'}
                      referrerPolicy="no-referrer"
                      className="mt-1.5 max-h-36 rounded-lg border border-slate-200 dark:border-slate-700 object-cover"
                    />
                  )}
                  {!vaultPreview && isSafeImageDataUrl(doc.filePreviewUrl) && (
                    <img
                      src={doc.filePreviewUrl}
                      alt={doc.fileName || 'Document enfant'}
                      referrerPolicy="no-referrer"
                      className="mt-1.5 max-h-32 rounded-lg border border-slate-200 dark:border-slate-700 object-cover"
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
