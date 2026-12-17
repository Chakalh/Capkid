import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const VAULT_MAX_BYTES = 5 * 1024 * 1024;
export const VAULT_MAX_DOCS_PER_FAMILY = 50;
export const VAULT_MAX_TOTAL_DOCS = 500;
export const VAULT_MAX_TOTAL_BYTES = 100 * 1024 * 1024;
export const SIGNED_URL_TTL_SEC = 60;

export type AllowedVaultMime =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'image/gif'
  | 'application/pdf';

const MIME_TO_EXT: Record<AllowedVaultMime, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
};

const EXT_TO_ALLOWED_MIMES: Record<string, AllowedVaultMime[]> = {
  png: ['image/png'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  webp: ['image/webp'],
  gif: ['image/gif'],
  pdf: ['application/pdf'],
};

export interface VaultDocumentRecord {
  docId: string;
  familyId: string;
  ownerUid: string;
  authorizedUids: Set<string>;
  kidId?: string;
  allowedRoles: Array<'maman' | 'papa' | 'kid'>;
  storageFilename: string;
  mimeType: AllowedVaultMime;
  sizeBytes: number;
  displayName: string;
  createdAt: string;
}

const VAULT_ROOT = path.resolve(process.cwd(), '.private-vault');
const documentsById = new Map<string, VaultDocumentRecord>();

let runtimeDocumentSecret: string | null = null;
function getDocumentSigningSecret(): string {
  const envSecret = process.env.DOCUMENT_URL_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (!runtimeDocumentSecret) {
    runtimeDocumentSecret = crypto.randomBytes(32).toString('hex');
  }
  return runtimeDocumentSecret;
}

function ensureVaultDirectory(): void {
  if (!fs.existsSync(VAULT_ROOT)) {
    fs.mkdirSync(VAULT_ROOT, { recursive: true, mode: 0o700 });
  }
}

export function detectMimeFromMagicBytes(buf: Buffer): AllowedVaultMime | null {
  if (!buf || buf.length < 8 || buf.length > VAULT_MAX_BYTES) return null;

  // Guard against embedded SVG / HTML / Script payloads masquerading with trailing headers
  const headText = buf.subarray(0, Math.min(buf.length, 4096)).toString('utf8').trimStart().toLowerCase();
  if (
    headText.startsWith('<svg') ||
    headText.startsWith('<?xml') ||
    headText.startsWith('<!doctype html') ||
    headText.startsWith('<html') ||
    headText.startsWith('<script') ||
    /<(svg|script|iframe|object|embed)\b/i.test(headText)
  ) {
    return null;
  }

  // Reject polyglot active HTML/script markers anywhere in the uploaded payload
  const fullLatin1 = buf.toString('latin1');
  if (/<(script|iframe|object|embed|svg)\b/i.test(fullLatin1)) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // GIF: GIF87a or GIF89a
  const gifSig = buf.subarray(0, 6).toString('ascii');
  if (gifSig === 'GIF87a' || gifSig === 'GIF89a') {
    return 'image/gif';
  }

  // WEBP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }

  // PDF: %PDF- (reject active/scriptable PDF dictionaries such as /JavaScript, /JS, /OpenAction, /AA, /Launch)
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    if (/\/(JavaScript|JS|OpenAction|AA|Launch|RichMedia|EmbeddedFile)\b/i.test(fullLatin1)) {
      return null;
    }
    return 'application/pdf';
  }

  return null;
}

export function sanitizeDisplayFileName(rawName: string, fallbackExt: string): string {
  const base = path.basename(rawName || `document.${fallbackExt}`);
  const clean = base
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^\.+/, '')
    .replace(/\.{2,}/g, '.')
    .slice(0, 100);
  const parsed = path.parse(clean || `document.${fallbackExt}`);
  const safeStem = (parsed.name || 'document').replace(/^\.+/, '').slice(0, Math.max(1, 100 - fallbackExt.length - 1));
  return `${safeStem || 'document'}.${fallbackExt}`;
}

export function validateAndStorePrivateDocument(params: {
  familyId: string;
  ownerUid: string;
  authorizedUids: string[];
  kidId?: string;
  claimedMimeType: string;
  claimedFileName: string;
  buffer: Buffer;
}): { ok: true; record: VaultDocumentRecord } | { ok: false; status: number; error: string } {
  const { familyId, ownerUid, authorizedUids, kidId, claimedMimeType, claimedFileName, buffer } =
    params;

  if (!buffer || buffer.length === 0) {
    return { ok: false, status: 400, error: 'Fichier vide.' };
  }
  if (buffer.length > VAULT_MAX_BYTES) {
    return { ok: false, status: 413, error: 'Fichier trop volumineux (max 5 Mo).' };
  }

  let familyCount = 0;
  let totalBytes = 0;
  for (const existing of documentsById.values()) {
    totalBytes += existing.sizeBytes;
    if (existing.familyId === familyId) {
      familyCount += 1;
    }
  }
  if (familyCount >= VAULT_MAX_DOCS_PER_FAMILY) {
    return { ok: false, status: 429, error: 'Quota de documents atteint pour ce foyer (max 50).' };
  }
  if (documentsById.size >= VAULT_MAX_TOTAL_DOCS || totalBytes + buffer.length > VAULT_MAX_TOTAL_BYTES) {
    return { ok: false, status: 507, error: 'Capacité maximale du coffre privé atteinte.' };
  }

  const detectedMime = detectMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    return {
      ok: false,
      status: 415,
      error: 'Signature binaire non reconnue ou dangereuse (seuls PNG, JPEG, WEBP, GIF et PDF sont acceptés).',
    };
  }

  const normalizedClaimedMime = claimedMimeType.trim().toLowerCase();
  if (normalizedClaimedMime && normalizedClaimedMime !== detectedMime) {
    // Allow image/jpg alias for image/jpeg
    if (!(normalizedClaimedMime === 'image/jpg' && detectedMime === 'image/jpeg')) {
      return {
        ok: false,
        status: 415,
        error: 'Incohérence entre le type MIME déclaré et les octets réels du fichier.',
      };
    }
  }

  const ext = path.extname(claimedFileName || '').replace('.', '').toLowerCase();
  if (ext) {
    const allowedForExt = EXT_TO_ALLOWED_MIMES[ext];
    if (!allowedForExt || !allowedForExt.includes(detectedMime)) {
      return {
        ok: false,
        status: 415,
        error: 'L’extension du fichier ne correspond pas à son contenu réel.',
      };
    }
  }

  const safeExt = MIME_TO_EXT[detectedMime];
  const docId = crypto.randomUUID();
  const storageFilename = `${docId}.${safeExt}`;

  ensureVaultDirectory();
  const targetPath = path.resolve(VAULT_ROOT, storageFilename);
  if (!targetPath.startsWith(VAULT_ROOT + path.sep)) {
    return { ok: false, status: 400, error: 'Chemin de stockage invalide.' };
  }

  fs.writeFileSync(targetPath, buffer, { mode: 0o600 });

  const record: VaultDocumentRecord = {
    docId,
    familyId,
    ownerUid,
    authorizedUids: new Set([ownerUid, ...authorizedUids]),
    kidId,
    allowedRoles: ['maman', 'papa', 'kid'],
    storageFilename,
    mimeType: detectedMime,
    sizeBytes: buffer.length,
    displayName: sanitizeDisplayFileName(claimedFileName, safeExt),
    createdAt: new Date().toISOString(),
  };
  documentsById.set(docId, record);

  return { ok: true, record };
}

export function authorizeDocumentAccess(
  docId: string,
  callerUid: string,
  callerRole: 'maman' | 'papa' | 'kid',
  action: 'read' | 'update' | 'delete',
  callerFamilyId?: string,
): { ok: true; record: VaultDocumentRecord } | { ok: false; status: number; error: string } {
  if (!/^[0-9a-f-]{36}$/i.test(docId)) {
    return { ok: false, status: 400, error: 'Identifiant de document invalide.' };
  }
  const record = documentsById.get(docId);
  if (!record) {
    return { ok: false, status: 404, error: 'Document introuvable.' };
  }
  if (callerFamilyId && record.familyId !== callerFamilyId) {
    return { ok: false, status: 403, error: 'Accès refusé à ce foyer.' };
  }
  const isAuthorizedUid = record.ownerUid === callerUid || record.authorizedUids.has(callerUid);
  if (!isAuthorizedUid) {
    return { ok: false, status: 403, error: 'Accès refusé à ce document.' };
  }
  if (!record.allowedRoles.includes(callerRole)) {
    return { ok: false, status: 403, error: 'Rôle non autorisé pour ce document.' };
  }
  if (action === 'update' && callerRole === 'kid') {
    return { ok: false, status: 403, error: 'Seul un parent peut modifier ou réaffecter ce document.' };
  }
  if (action === 'delete' && callerRole === 'kid') {
    return { ok: false, status: 403, error: 'Seul un parent peut supprimer ce document.' };
  }
  return { ok: true, record };
}

export function createSignedDocumentDownloadToken(
  docId: string,
  uid: string,
  familyId: string,
  nowSec = Math.floor(Date.now() / 1000),
): { exp: number; sig: string; url: string } {
  const exp = nowSec + SIGNED_URL_TTL_SEC;
  const sig = crypto
    .createHmac('sha256', getDocumentSigningSecret())
    .update(`${docId}:${uid}:${familyId}:${exp}`)
    .digest('base64url');
  return {
    exp,
    sig,
    url: `/api/documents/download?docId=${encodeURIComponent(docId)}&exp=${exp}&sig=${encodeURIComponent(sig)}`,
  };
}

export function verifySignedDocumentDownloadToken(
  docId: string,
  uid: string,
  familyId: string,
  exp: number,
  sig: string,
  nowSec = Math.floor(Date.now() / 1000),
): boolean {
  if (
    !/^[0-9a-f-]{36}$/i.test(docId) ||
    !uid ||
    !familyId ||
    !sig ||
    !Number.isFinite(exp) ||
    exp <= nowSec
  ) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', getDocumentSigningSecret())
    .update(`${docId}:${uid}:${familyId}:${exp}`)
    .digest('base64url');
  const bufA = Buffer.from(sig, 'utf8');
  const bufB = Buffer.from(expected, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function readPrivateDocumentBuffer(record: VaultDocumentRecord): Buffer | null {
  const filePath = path.resolve(VAULT_ROOT, record.storageFilename);
  if (!filePath.startsWith(VAULT_ROOT + path.sep)) return null;
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath);
}

export function deletePrivateDocument(docId: string): boolean {
  const record = documentsById.get(docId);
  if (!record) return false;
  const filePath = path.resolve(VAULT_ROOT, record.storageFilename);
  if (filePath.startsWith(VAULT_ROOT + path.sep) && fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // Ignore unlink race
    }
  }
  documentsById.delete(docId);
  return true;
}

export function updatePrivateDocumentMetadata(
  docId: string,
  patch: { kidId?: string; displayName?: string },
): VaultDocumentRecord | null {
  const record = documentsById.get(docId);
  if (!record) return null;
  if (patch.kidId !== undefined) {
    const cleanKid = patch.kidId.trim();
    record.kidId = cleanKid || undefined;
  }
  if (patch.displayName !== undefined && patch.displayName.trim()) {
    const fallbackExt = MIME_TO_EXT[record.mimeType];
    record.displayName = sanitizeDisplayFileName(patch.displayName, fallbackExt);
  }
  return record;
}

export function listFamilyDocuments(familyId: string, callerUid: string, kidId?: string) {
  return Array.from(documentsById.values())
    .filter(
      (d) =>
        d.familyId === familyId &&
        (d.ownerUid === callerUid || d.authorizedUids.has(callerUid)) &&
        (!kidId || d.kidId === kidId),
    )
    .map((d) => ({
      docId: d.docId,
      familyId: d.familyId,
      kidId: d.kidId,
      displayName: d.displayName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      createdAt: d.createdAt,
    }));
}

export function eraseFamilyDocuments(familyId: string): number {
  let deleted = 0;
  for (const [docId, record] of documentsById.entries()) {
    if (record.familyId === familyId) {
      if (deletePrivateDocument(docId)) {
        deleted += 1;
      }
    }
  }
  return deleted;
}
