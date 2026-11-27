import { AuditLogModel } from '../models/Entities.js';
import type { AuthUser } from '../middleware/auth.js';

const SENSITIVE_KEYS = new Set(['password', 'passwordHash', 'token', 'secret', 'smtpPass']);

function redact(obj?: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!obj) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = SENSITIVE_KEYS.has(k) ? '[REDACTED]' : v;
  }
  return out;
}

export async function recordAudit(params: {
  actor?: AuthUser | { name: string; id?: string; role?: string } | null;
  action: string;
  entityType?: string;
  leadCode?: string;
  detail?: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  requestId?: string;
  source?: string;
}): Promise<void> {
  await AuditLogModel.create({
    actorName: params.actor?.name || 'System',
    actorId: params.actor?.id || '',
    actorRole: params.actor?.role || 'System',
    action: params.action,
    entityType: params.entityType || 'Lead',
    leadCode: params.leadCode || '',
    detail: params.detail || '',
    beforeRedacted: redact(params.before),
    afterRedacted: redact(params.after),
    requestId: params.requestId || '',
    source: params.source || 'api',
  });
}
