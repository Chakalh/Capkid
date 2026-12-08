import { SecureVaultService } from './SecureVaultService';
import { ALLOWED_DOC_MIME_TYPES, MAX_UPLOAD_BYTES } from './SecuritySanitizer';

export interface UploadedVaultDoc {
  docId: string;
  kidId?: string;
  displayName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export const DocumentVaultService = {
  async uploadPrivateDocument(params: {
    familyId: string;
    kidId?: string;
    file: File;
  }): Promise<{ ok: true; doc: UploadedVaultDoc } | { ok: false; error: string }> {
    const { familyId, kidId, file } = params;

    if (!ALLOWED_DOC_MIME_TYPES.has(file.type)) {
      return {
        ok: false,
        error: 'Format non autorisé (uniquement PNG, JPG, WEBP, GIF ou PDF).',
      };
    }
    if (file.size === 0 || file.size > MAX_UPLOAD_BYTES) {
      return { ok: false, error: 'Taille invalide (maximum 5 Mo).' };
    }

    const bearer = await SecureVaultService.getValidBearerHeader();
    if (!bearer || !familyId || familyId === 'famille-capkid-demo') {
      return {
        ok: false,
        error:
          'Session parent Google/Apple requise pour chiffrer et déposer le document dans le coffre privé.',
      };
    }

    try {
      const arrayBuf = await file.arrayBuffer();
      const dataBase64 = arrayBufferToBase64(arrayBuf);

      const res = await fetch('/api/documents/upload', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: bearer,
        },
        body: JSON.stringify({
          familyId,
          kidId,
          fileName: file.name,
          mimeType: file.type,
          dataBase64,
        }),
      });
      const json = (await res.json()) as Partial<UploadedVaultDoc> & { error?: string };
      if (!res.ok || !json.docId) {
        return { ok: false, error: json.error || 'Envoi vers le coffre privé refusé.' };
      }

      return {
        ok: true,
        doc: {
          docId: json.docId,
          kidId: json.kidId || kidId,
          displayName: json.displayName || file.name,
          mimeType: json.mimeType || file.type,
          sizeBytes: json.sizeBytes || file.size,
          createdAt: json.createdAt || new Date().toISOString(),
        },
      };
    } catch {
      return { ok: false, error: 'Impossible de joindre le coffre documentaire sécurisé.' };
    }
  },

  async fetchSignedBlobUrl(
    docId: string,
  ): Promise<{ ok: true; blobUrl: string; mimeType: string } | { ok: false; error: string }> {
    const bearer = await SecureVaultService.getValidBearerHeader();
    if (!bearer) {
      return { ok: false, error: 'Authentification requise pour consulter ce document.' };
    }

    try {
      const signRes = await fetch(`/api/documents/${encodeURIComponent(docId)}/signed-url`, {
        method: 'POST',
        headers: { Authorization: bearer },
      });
      const signJson = (await signRes.json()) as { url?: string; error?: string };
      if (!signRes.ok || !signJson.url) {
        return { ok: false, error: signJson.error || 'Accès au document refusé.' };
      }

      const fileRes = await fetch(signJson.url, {
        method: 'GET',
        headers: { Authorization: bearer },
        cache: 'no-store',
      });
      if (!fileRes.ok) {
        return { ok: false, error: 'Lien signé expiré ou accès refusé.' };
      }
      const blob = await fileRes.blob();
      const blobUrl = URL.createObjectURL(blob);
      return { ok: true, blobUrl, mimeType: blob.type || 'application/octet-stream' };
    } catch {
      return { ok: false, error: 'Erreur de récupération du document sécurisé.' };
    }
  },

  async listPrivateDocuments(
    familyId: string,
    kidId?: string,
  ): Promise<{ ok: true; documents: UploadedVaultDoc[] } | { ok: false; error: string }> {
    const bearer = await SecureVaultService.getValidBearerHeader();
    if (!bearer || !familyId || familyId === 'famille-capkid-demo') {
      return { ok: true, documents: [] };
    }
    try {
      const qs = new URLSearchParams({ familyId });
      if (kidId) qs.set('kidId', kidId);
      const res = await fetch(`/api/documents?${qs.toString()}`, {
        method: 'GET',
        headers: { Authorization: bearer },
      });
      const json = (await res.json()) as { documents?: UploadedVaultDoc[]; error?: string };
      if (!res.ok) {
        return { ok: false, error: json.error || 'Lecture des documents refusée.' };
      }
      return { ok: true, documents: json.documents ?? [] };
    } catch {
      return { ok: false, error: 'Impossible de charger les documents du coffre privé.' };
    }
  },

  async updatePrivateDocument(
    docId: string,
    patch: { kidId?: string; displayName?: string },
  ): Promise<{ ok: true; doc: UploadedVaultDoc } | { ok: false; error: string }> {
    const bearer = await SecureVaultService.getValidBearerHeader();
    if (!bearer) {
      return { ok: false, error: 'Authentification requise.' };
    }
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(docId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: bearer,
        },
        body: JSON.stringify(patch),
      });
      const json = (await res.json()) as { doc?: UploadedVaultDoc; error?: string };
      if (!res.ok || !json.doc) {
        return { ok: false, error: json.error || 'Modification refusée.' };
      }
      return { ok: true, doc: json.doc };
    } catch {
      return { ok: false, error: 'Erreur réseau lors de la modification.' };
    }
  },

  async deletePrivateDocument(docId: string): Promise<{ ok: boolean; error?: string }> {
    const bearer = await SecureVaultService.getValidBearerHeader();
    if (!bearer) {
      return { ok: false, error: 'Authentification requise.' };
    }
    try {
      const res = await fetch(`/api/documents/${encodeURIComponent(docId)}`, {
        method: 'DELETE',
        headers: { Authorization: bearer },
      });
      const json = (await res.json()) as { deleted?: boolean; error?: string };
      if (!res.ok || !json.deleted) {
        return { ok: false, error: json.error || 'Suppression refusée.' };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Erreur réseau lors de la suppression.' };
    }
  },
};
