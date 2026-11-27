import { Router } from 'express';
import { z } from 'zod';
import { DEFAULT_EMAIL_TEMPLATES, composeEmailSchema } from '@onepws/shared';
import {
  buildLeadScopeFilter,
  canUserAccessLead,
  requireAuth,
  requirePermission,
} from '../middleware/auth.js';
import { env } from '../config/env.js';
import { LeadModel } from '../models/Lead.js';
import { CommunicationModel, NotificationModel } from '../models/Entities.js';
import {
  dispatchCommunication,
  isLiveEmailActive,
  isSmtpConfigured,
  queueEmail,
  sendTestEmail,
  verifySmtpConnection,
} from '../services/email.js';
import { getSystemConfig } from '../services/automation.js';
import { recordAudit } from '../services/audit.js';

export const communicationsRouter = Router();
communicationsRouter.use(requireAuth);

communicationsRouter.get('/', async (req, res) => {
  const scope = buildLeadScopeFilter(req.user!);
  const visibleLeads = await LeadModel.find(scope).select('leadCode').lean();
  const visibleCodes = new Set(visibleLeads.map((l) => l.leadCode));

  const isPrivileged = req.user!.scope === 'all' || ['Admin', 'Management'].includes(req.user!.role);
  const all = await CommunicationModel.find().sort({ createdAt: -1 }).limit(300).lean();

  const items = all.filter((c) => {
    if (c.type === 'Daily management digest') return isPrivileged;
    if (!c.leadCode) return isPrivileged;
    return visibleCodes.has(c.leadCode);
  });

  const [liveEmailActive, cfg] = await Promise.all([isLiveEmailActive(), getSystemConfig()]);

  res.json({
    liveEmailActive,
    smtpConfigured: isSmtpConfigured(),
    smtpHost: env.smtpHost || '',
    smtpUser: env.smtpUser || '',
    emailControls: {
      liveEmailEnabled: Boolean(cfg.liveEmailEnabled || env.liveEmailEnabled),
      ack: cfg.ack,
      assign: cfg.assign,
      reminder: cfg.reminder,
      escalate: cfg.escalate,
      autoDeliver: cfg.autoDeliver,
      digest: cfg.digest,
      senderEmail: cfg.senderEmail || env.emailFrom,
      emailSenderName: cfg.emailSenderName || 'ONEPWS Lead Intelligence',
      emailCc: cfg.emailCc || '',
      managerEmail: cfg.managerEmail || 'manager@onepws.com',
      emailTemplates:
        cfg.emailTemplates && cfg.emailTemplates.length > 0
          ? cfg.emailTemplates
          : DEFAULT_EMAIL_TEMPLATES,
    },
    items: items.map((c) => ({ ...c, id: String(c._id) })),
    counts: {
      total: items.length,
      queued: items.filter((c) => c.status === 'queued' || c.status === 'sandbox_captured').length,
      processed: items.filter((c) => ['accepted', 'sent', 'delivered'].includes(c.status)).length,
      failed: items.filter((c) => ['failed', 'bounced'].includes(c.status)).length,
      assignmentEmails: items.filter((c) => c.type === 'Lead assigned').length,
    },
  });
});

communicationsRouter.post(
  '/test-smtp',
  requirePermission('settings:manage'),
  async (req, res) => {
    const schema = z.object({
      testTo: z.string().trim().email().optional().or(z.literal('')),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
      return;
    }

    const verify = await verifySmtpConnection();
    if (!verify.ok) {
      res.status(502).json({ ok: false, message: verify.message });
      return;
    }

    if (parsed.data.testTo) {
      const sent = await sendTestEmail(parsed.data.testTo);
      await recordAudit({
        actor: req.user,
        action: 'SMTP test email sent',
        entityType: 'Communication',
        detail: `${parsed.data.testTo} -> ${sent.ok ? 'OK' : sent.message}`,
        requestId: req.requestId,
      });
      res.status(sent.ok ? 200 : 502).json(sent);
      return;
    }

    res.json(verify);
  }
);

communicationsRouter.post(
  '/compose',
  requirePermission('communications:send'),
  async (req, res) => {
    const parsed = composeEmailSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
      return;
    }
    const d = parsed.data;
    let leadCode = '';
    if (d.leadId) {
      const q = d.leadId.startsWith('L-') ? { leadCode: d.leadId } : { _id: d.leadId };
      const lead = await LeadModel.findOne({ ...q, archivedAt: null }).lean();
      if (!lead) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Lead not found' } });
        return;
      }
      if (!canUserAccessLead(req.user!, lead)) {
        res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
        return;
      }
      leadCode = lead.leadCode;
    }

    let comm = await queueEmail({
      type: 'Manual email',
      leadCode,
      to: d.to,
      cc: d.cc,
      subject: d.subject,
      body: d.body,
    });

    if (comm && d.sendNow) {
      comm = await dispatchCommunication(String(comm._id));
    }

    res.status(201).json({ communication: comm ? { ...comm.toObject(), id: String(comm._id) } : null });
  }
);

communicationsRouter.post(
  '/:id/process',
  requirePermission('communications:send'),
  async (req, res) => {
    const comm = await dispatchCommunication(String(req.params.id));
    if (!comm) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Message not found' } });
      return;
    }
    await recordAudit({
      actor: req.user,
      action: 'Communication processed',
      entityType: 'Communication',
      leadCode: comm.leadCode,
      detail: `${comm.type} -> ${comm.status}`,
      requestId: req.requestId,
    });
    res.json({ communication: { ...comm.toObject(), id: String(comm._id) } });
  }
);

communicationsRouter.post(
  '/process-outbox',
  requirePermission('communications:send'),
  async (req, res) => {
    const pending = await CommunicationModel.find({
      status: { $in: ['queued', 'sandbox_captured', 'failed'] },
    }).limit(100);

    let processed = 0;
    for (const c of pending) {
      await dispatchCommunication(String(c._id));
      processed++;
    }
    res.json({ ok: true, processed });
  }
);

// In-app notifications
communicationsRouter.get('/notifications', async (req, res) => {
  const items = await NotificationModel.find({
    $or: [{ userId: req.user!.id }, { recipientRole: req.user!.role }],
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.json({
    items: items.map((n) => ({ ...n, id: String(n._id) })),
    unreadCount: items.filter((n) => !n.read).length,
  });
});

communicationsRouter.patch('/notifications/:id/read', async (req, res) => {
  await NotificationModel.updateOne(
    { _id: req.params.id, $or: [{ userId: req.user!.id }, { recipientRole: req.user!.role }] },
    { $set: { read: true, readAt: new Date() } }
  );
  res.json({ ok: true });
});
