import crypto from 'node:crypto';

export type AuditEventType =
  | 'AUTH_SESSION_CREATED'
  | 'AUTH_SESSION_REFRESHED'
  | 'AUTH_SESSION_REVOKED'
  | 'AUTH_TOKEN_REUSE_BLOCKED'
  | 'AUTH_PIN_UPDATED'
  | 'AUTH_PIN_FAILED'
  | 'AUTH_PIN_LOCKED'
  | 'AUTH_PIN_VERIFIED'
  | 'DOC_UPLOADED'
  | 'DOC_LISTED'
  | 'DOC_SIGNED_URL_ISSUED'
  | 'DOC_DOWNLOADED'
  | 'DOC_UPDATED'
  | 'DOC_DELETED'
  | 'DOC_ACCESS_DENIED'
  | 'RGPD_EXPORTED'
  | 'RGPD_ERASED';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  eventType: AuditEventType;
  outcome: 'ALLOW' | 'DENY';
  actorHash: string;
  familyId: string;
  resourceId?: string;
  meta?: Record<string, string | number | boolean>;
}

const SENSITIVE_KEY_RE =
  /token|secret|pin|password|passcode|authorization|cookie|base64|content|body|email|fcm/i;

const MAX_LOGS_PER_FAMILY = 200;
const MAX_TOTAL_FAMILIES = 500;
const auditStore = new Map<string, AuditLogEntry[]>();

function hashIdentifier(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 12);
}

export function sanitizeAuditMetadata(
  raw?: Record<string, unknown>,
): Record<string, string | number | boolean> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (SENSITIVE_KEY_RE.test(key)) {
      continue;
    }
    if (typeof val === 'string') {
      if (val.startsWith('Bearer ') || val.startsWith('data:')) continue;
      clean[key.slice(0, 40)] = val.slice(0, 120);
    } else if (typeof val === 'number' && Number.isFinite(val)) {
      clean[key.slice(0, 40)] = val;
    } else if (typeof val === 'boolean') {
      clean[key.slice(0, 40)] = val;
    }
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

export const auditLogger = {
  record(params: {
    eventType: AuditEventType;
    outcome: 'ALLOW' | 'DENY';
    actorUid?: string;
    ip?: string;
    familyId: string;
    resourceId?: string;
    meta?: Record<string, unknown>;
  }): AuditLogEntry {
    const familyKey = params.familyId || '_system';
    if (!auditStore.has(familyKey) && auditStore.size >= MAX_TOTAL_FAMILIES) {
      const oldestKey = auditStore.keys().next().value;
      if (oldestKey) auditStore.delete(oldestKey);
    }

    const entry: AuditLogEntry = {
      id: `aud_${crypto.randomUUID()}`,
      timestamp: new Date().toISOString(),
      eventType: params.eventType,
      outcome: params.outcome,
      actorHash: hashIdentifier(`${params.actorUid || 'anonymous'}:${params.ip || 'unknown'}`),
      familyId: familyKey,
      resourceId: params.resourceId?.slice(0, 80),
      meta: sanitizeAuditMetadata(params.meta),
    };

    const list = auditStore.get(familyKey) ?? [];
    list.unshift(entry);
    if (list.length > MAX_LOGS_PER_FAMILY) {
      list.length = MAX_LOGS_PER_FAMILY;
    }
    auditStore.set(familyKey, list);
    return entry;
  },

  listForFamily(familyId: string, limit = 50): AuditLogEntry[] {
    const list = auditStore.get(familyId) ?? [];
    return list.slice(0, Math.max(1, Math.min(200, limit)));
  },

  eraseFamily(familyId: string): number {
    const count = (auditStore.get(familyId) ?? []).length;
    auditStore.delete(familyId);
    return count;
  },
};
