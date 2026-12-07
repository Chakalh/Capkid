import React, { useRef, useState } from 'react';
import { FileUp, Paperclip, Send } from 'lucide-react';
import {
  ALLOWED_DOC_MIME_TYPES,
  isSafeImageDataUrl,
  MAX_UPLOAD_BYTES,
} from '../../services/SecuritySanitizer';
import { useCapKidStore } from '../../store/useCapKidStore';

export const KidDocsTab: React.FC = () => {
  const sendKidInboxItem = useCapKidStore((s) => s.sendKidInboxItem);
  const showToast = useCapKidStore((s) => s.showToast);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [docName, setDocName] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | undefined>(undefined);
  const [fileSize, setFileSize] = useState<string | undefined>(undefined);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!ALLOWED_DOC_MIME_TYPES.has(file.type)) {
      showToast('Format non supporté (accepté : PNG, JPG, WEBP, GIF ou PDF).');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      showToast('Fichier trop volumineux (maximum 5 Mo).');
      e.target.value = '';
      return;
    }
    setDocName(file.name.slice(0, 120));
    setFileSize(`${Math.max(1, Math.round(file.size / 1024))} Ko`);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string' && isSafeImageDataUrl(reader.result)) {
          setPreviewUrl(reader.result);
        } else {
          setPreviewUrl(undefined);
        }
      };
      reader.readAsDataURL(file);
    } else {
      setPreviewUrl(undefined);
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = docName.trim() || 'Autorisation_sortie_ecole.pdf';
    sendKidInboxItem({
      type: 'Document',
      text: `Document transmis : ${finalName}`,
      fileName: finalName,
      fileSize,
      filePreviewUrl: isSafeImageDataUrl(previewUrl) ? previewUrl : undefined,
    });
    setDocName('');
    setPreviewUrl(undefined);
    setFileSize(undefined);
    if (fileInputRef.current) fileInputRef.current.value = '';
    showToast('Document envoyé aux parents');
  };

  return (
    <div className="space-y-3">
      <form
        onSubmit={handleSend}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3"
      >
        <div>
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Transmettre un document
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Photo du carnet de correspondance ou fichier PDF scolaire
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf"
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
          <span>Choisir une photo ou un PDF</span>
          {fileSize && (
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {docName} ({fileSize})
            </span>
          )}
        </button>

        {previewUrl && (
          <img
            src={previewUrl}
            alt="Aperçu du document"
            referrerPolicy="no-referrer"
            className="max-h-36 w-full rounded-xl border border-slate-200 dark:border-slate-700 object-cover"
          />
        )}

        <div className="flex items-center gap-2">
          <Paperclip className="h-4 w-4 text-slate-400 shrink-0" />
          <input
            type="text"
            value={docName}
            onChange={(e) => setDocName(e.target.value)}
            placeholder="Nom du fichier (ex. Autorisation_sortie.pdf)"
            className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs font-medium text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 px-4 text-xs font-bold text-white transition-colors"
        >
          <Send className="h-4 w-4" />
          <span>Envoyer aux parents</span>
        </button>
      </form>
    </div>
  );
};
