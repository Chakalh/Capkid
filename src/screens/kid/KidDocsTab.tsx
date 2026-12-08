import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eye, FileText, FileUp, Loader2, Lock, Paperclip, Send } from 'lucide-react';
import { DocumentVaultService } from '../../services/DocumentVaultService';
import {
  ALLOWED_DOC_MIME_TYPES,
  isSafeImageDataUrl,
  MAX_UPLOAD_BYTES,
} from '../../services/SecuritySanitizer';
import { useCapKidStore } from '../../store/useCapKidStore';

export const KidDocsTab: React.FC = () => {
  const familyId = useCapKidStore((s) => s.settings.familyId);
  const activeProfileId = useCapKidStore((s) => s.activeProfileId);
  const kids = useCapKidStore((s) => s.kids);
  const inbox = useCapKidStore((s) => s.inbox);
  const sendKidInboxItem = useCapKidStore((s) => s.sendKidInboxItem);
  const syncPrivateVaultDocuments = useCapKidStore((s) => s.syncPrivateVaultDocuments);
  const showToast = useCapKidStore((s) => s.showToast);

  const primaryKidId = kids[0]?.id || 'kid1';
  const activeKid = kids.find((k) => k.id === activeProfileId) ?? kids[0];
  const activeKidId = activeKid?.id || primaryKidId;

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docName, setDocName] = useState('');
  const [fileSize, setFileSize] = useState<string | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [loadingDocId, setLoadingDocId] = useState<string | null>(null);
  const [blobPreviews, setBlobPreviews] = useState<
    Record<string, { url: string; mimeType: string }>
  >({});

  useEffect(() => {
    void syncPrivateVaultDocuments();
  }, [familyId, syncPrivateVaultDocuments]);

  useEffect(() => {
    return () => {
      Object.values(blobPreviews).forEach((entry) => URL.revokeObjectURL(entry.url));
    };
  }, [blobPreviews]);

  const myDocuments = useMemo(
    () =>
      inbox.filter(
        (item) =>
          (item.type === 'Document' || Boolean(item.vaultDocId)) &&
          (item.kidId || primaryKidId) === activeKidId,
      ),
    [inbox, activeKidId, primaryKidId],
  );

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
    setDocName(file.name.slice(0, 120));
    setFileSize(`${Math.max(1, Math.round(file.size / 1024))} Ko`);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);

    if (!selectedFile) {
      setUploadError('Sélectionnez d’abord une photo ou un PDF à chiffrer dans le coffre privé.');
      return;
    }

    setUploading(true);
    try {
      const res = await DocumentVaultService.uploadPrivateDocument({
        familyId,
        kidId: activeKidId,
        file: selectedFile,
      });
      if (!res.ok) {
        setUploadError(res.error);
        showToast(res.error);
        return;
      }

      const displayLabel = docName.trim() || res.doc.displayName;
      sendKidInboxItem({
        type: 'Document',
        text: `Document sécurisé : ${displayLabel}`,
        kidId: activeKidId,
        vaultDocId: res.doc.docId,
        mimeType: res.doc.mimeType,
        fileName: displayLabel,
        fileSize: fileSize || `${Math.max(1, Math.round(res.doc.sizeBytes / 1024))} Ko`,
      });
      setSelectedFile(null);
      setDocName('');
      setFileSize(undefined);
      if (fileInputRef.current) fileInputRef.current.value = '';
      showToast('Document vérifié et stocké dans le coffre privé');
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

  return (
    <div className="space-y-3">
      <form
        onSubmit={(e) => void handleSend(e)}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Documents de {activeKid?.name ?? 'l’enfant'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Coffre privé 100 % authentifié (PNG, JPG, WEBP, GIF, PDF · max 5 Mo)
            </p>
          </div>
          <span className="flex items-center gap-1 text-[10.5px] font-bold text-teal-700 dark:text-teal-400 shrink-0">
            <Lock className="h-3 w-3" />
            <span>Privé</span>
          </span>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
          onChange={handleFileChange}
          className="hidden"
          id="kid-doc-file-input"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex min-h-[84px] w-full flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-sky-300 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/20 p-4 text-xs font-semibold text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors"
        >
          <FileUp className="h-5 w-5" />
          <span>{selectedFile ? 'Changer le fichier' : 'Choisir une photo ou un PDF'}</span>
          {fileSize && (
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
              {docName} ({fileSize})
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
            value={docName}
            onChange={(e) => setDocName(e.target.value)}
            placeholder="Libellé du document (ex. Autorisation sortie)"
            className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={uploading || !selectedFile}
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-55 px-4 text-xs font-bold text-white transition-colors"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          <span>{uploading ? 'Vérification & envoi sécurisé…' : 'Envoyer au coffre privé'}</span>
        </button>
      </form>

      {/* Child's own documents list */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100">
            Mes documents déposés
          </h3>
          <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
            {myDocuments.length} fichier(s)
          </span>
        </div>

        {myDocuments.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Aucun document enregistré pour {activeKid?.name ?? 'toi'} pour le moment.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {myDocuments.map((doc) => {
              const vaultPreview = doc.vaultDocId ? blobPreviews[doc.vaultDocId] : undefined;
              const isImage = doc.mimeType?.startsWith('image/');
              return (
                <div key={doc.id} className="py-2.5 first:pt-0.5 last:pb-0.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                        <FileText className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                        <span className="truncate">{doc.fileName || doc.text}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        {doc.timestamp}
                        {doc.fileSize ? ` · ${doc.fileSize}` : ''}
                      </div>
                    </div>

                    {doc.vaultDocId && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isImage && (
                          <button
                            type="button"
                            disabled={loadingDocId === doc.vaultDocId}
                            onClick={() =>
                              void handleOpenSignedDoc(doc.vaultDocId!, doc.fileName, false)
                            }
                            aria-label="Afficher le document"
                            className="flex min-h-[36px] items-center gap-1 rounded-lg border border-sky-200 dark:border-sky-800 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-sky-700 dark:text-sky-300"
                          >
                            {loadingDocId === doc.vaultDocId ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Eye className="h-3 w-3" />
                            )}
                            <span>Voir</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={loadingDocId === doc.vaultDocId}
                          onClick={() =>
                            void handleOpenSignedDoc(doc.vaultDocId!, doc.fileName, true)
                          }
                          aria-label="Télécharger le document"
                          className="flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <Download className="h-3 w-3" />
                          <span>Ouvrir</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {vaultPreview && (
                    <img
                      src={vaultPreview.url}
                      alt={doc.fileName || 'Mon document'}
                      referrerPolicy="no-referrer"
                      className="max-h-32 rounded-lg border border-slate-200 dark:border-slate-700 object-cover"
                    />
                  )}
                  {!vaultPreview && isSafeImageDataUrl(doc.filePreviewUrl) && (
                    <img
                      src={doc.filePreviewUrl}
                      alt={doc.fileName || 'Mon document'}
                      referrerPolicy="no-referrer"
                      className="max-h-28 rounded-lg border border-slate-200 dark:border-slate-700 object-cover"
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
