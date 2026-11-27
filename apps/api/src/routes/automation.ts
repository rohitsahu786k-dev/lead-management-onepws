import { Router } from 'express';
import {
  MARKETERS,
  getProductBucket,
  isLeadOpen,
  settingsUpdateSchema,
  webhookInboundSchema,
} from '@onepws/shared';
import { env } from '../config/env.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { LeadModel } from '../models/Lead.js';
import {
  AutomationRunModel,
  CommunicationModel,
  InboundEventModel,
} from '../models/Entities.js';
import {
  autoRouteSingleLead,
  generateManagementDigestText,
  getNextLeadCode,
  getSystemConfig,
  runAutomationCycle,
} from '../services/automation.js';
import { queueEmail } from '../services/email.js';
import { recordAudit } from '../services/audit.js';
import { serializeLead } from './leads.js';

export const automationRouter = Router();
automationRouter.use(requireAuth);

automationRouter.get('/status', requireRoles('Admin'), async (_req, res) => {
  const [cfg, ingestEvents, runs, openLeads] = await Promise.all([
    getSystemConfig(),
    InboundEventModel.find().sort({ createdAt: -1 }).limit(40).lean(),
    AutomationRunModel.find().sort({ createdAt: -1 }).limit(20).lean(),
    LeadModel.find({
      archivedAt: null,
      closeStatus: null,
      forwardingStatus: { $ne: 'Rejected' },
      assignedAt: { $ne: null },
      firstContactAt: null,
    }).lean(),
  ]);

  res.json({
    config: cfg,
    kpis: {
      acceptedEvents: ingestEvents.filter((e) => e.result === 'Accepted').length,
      duplicateEvents: ingestEvents.filter((e) => e.result === 'Duplicate').length,
      firstResponseDue: openLeads.filter(isLeadOpen).length,
      automationRuns: runs.length,
    },
    ingestEvents: ingestEvents.map((e) => ({ ...e, id: String(e._id) })),
    runs: runs.map((r) => ({ ...r, id: String(r._id) })),
  });
});

automationRouter.patch('/config', requireRoles('Admin'), async (req, res) => {
  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }
  const cfg = await getSystemConfig();
  Object.assign(cfg, parsed.data);
  await cfg.save();

  await recordAudit({
    actor: req.user,
    action: 'Workflow configuration saved',
    entityType: 'Settings',
    detail: Object.keys(parsed.data).join(', '),
    requestId: req.requestId,
  });

  res.json({ config: cfg });
});

automationRouter.post('/run', requireRoles('Admin'), async (req, res) => {
  const run = await runAutomationCycle('manual');
  await recordAudit({
    actor: req.user,
    action: 'Automation cycle triggered',
    entityType: 'Automation',
    detail: run.notes,
    requestId: req.requestId,
  });
  res.json({ run });
});

automationRouter.post('/reminders', requireRoles('Admin', 'Coordinator', 'Marketing', 'Sales'), async (_req, res) => {
  const run = await runAutomationCycle('manual');
  res.json({ ok: true, alerts: run.alerts, routed: run.routed });
});

automationRouter.post('/simulate-event', requireRoles('Admin'), async (req, res) => {
  const parsed = webhookInboundSchema.safeParse(req.body);
  if (!parsed.success) {
    const eventId = String(req.body?.eventId || 'invalid-event');
    await InboundEventModel.create({
      provider: 'simulator',
      eventId,
      result: 'Rejected',
      reason: 'Required fields or master values invalid',
    });
    res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid event payload', details: parsed.error.flatten() },
    });
    return;
  }

  const d = parsed.data;
  const businessUnit = d.businessUnit || d.company;
  const enquiryGroup = d.enquiryGroup || d.group || 'Domestic';
  const companyName = d.companyName || d.client;
  const contactName = d.contactName || d.contact;

  if (!businessUnit || !companyName || !contactName) {
    await InboundEventModel.create({
      provider: 'simulator',
      eventId: d.eventId,
      result: 'Rejected',
      reason: 'Missing businessUnit, companyName, or contactName',
    });
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Missing required fields' } });
    return;
  }

  // Exact event ID idempotency
  const existingEvent = await InboundEventModel.findOne({
    eventId: d.eventId,
    result: 'Accepted',
  }).lean();
  if (existingEvent) {
    await InboundEventModel.create({
      provider: 'simulator',
      eventId: d.eventId,
      result: 'Duplicate',
      leadCode: existingEvent.leadCode,
      reason: 'Already processed event ID',
    });
    res.status(200).json({ result: 'Duplicate', leadCode: existingEvent.leadCode });
    return;
  }

  // Business duplicate detection
  const email = (d.email || '').toLowerCase();
  const normalizedPhone = (d.phone || '').replace(/\D/g, '');
  if (email || normalizedPhone) {
    const orConds: Record<string, unknown>[] = [];
    if (email) orConds.push({ email });
    if (normalizedPhone) orConds.push({ normalizedPhone });
    const dupe = await LeadModel.findOne({
      archivedAt: null,
      product: d.product,
      subject: new RegExp(`^${d.subject.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'),
      $or: orConds,
    }).lean();
    if (dupe) {
      await InboundEventModel.create({
        provider: 'simulator',
        eventId: d.eventId,
        result: 'Duplicate',
        leadCode: dupe.leadCode,
        reason: 'Same contact, product and subject; held for review',
      });
      res.status(200).json({ result: 'Duplicate', leadCode: dupe.leadCode });
      return;
    }
  }

  const leadCode = await getNextLeadCode();
  const todayStr = new Date().toISOString().slice(0, 10);
  const lead = await LeadModel.create({
    leadCode,
    receivedDate: todayStr,
    receivedAtUTC: new Date(),
    enquiryGroup,
    businessUnit,
    source: d.source,
    enteredByName: MARKETERS[0],
    ownerName: '',
    product: d.product,
    productBucket: getProductBucket(d.product),
    companyName,
    normalizedCompanyName: companyName.trim().toLowerCase(),
    contactName,
    email,
    phone: d.phone || '',
    normalizedPhone,
    subject: d.subject,
    description: d.description || '',
    forwardingStatus: 'Pending',
    leadStage: 'New',
    region: d.region || 'Other / Unspecified',
    country: d.country || (enquiryGroup === 'Domestic' ? 'India' : ''),
    city: d.city || '',
    priority: d.priority || 'Normal',
    eventId: d.eventId,
    utmSource: d.utmSource || null,
    utmMedium: d.utmMedium || null,
    utmCampaign: d.utmCampaign || null,
    landingPage: d.landingPage || null,
    consentStatus: d.consent ? 'granted' : 'unknown',
    lastMeaningfulActivityAt: new Date(),
    createdBy: req.user!.name,
    updatedBy: req.user!.name,
  });

  await InboundEventModel.create({
    provider: 'simulator',
    eventId: d.eventId,
    result: 'Accepted',
    leadCode: lead.leadCode,
    reason: 'Captured via simulator',
  });

  await recordAudit({
    actor: req.user,
    action: 'Simulated inbound event accepted',
    leadCode: lead.leadCode,
    detail: d.eventId,
    requestId: req.requestId,
  });

  const cfg = await getSystemConfig();
  if (cfg.ack && email) {
    await queueEmail({
      dedupKey: `ack:${lead.leadCode}`,
      type: 'Enquiry acknowledgement',
      leadCode: lead.leadCode,
      to: email,
      subject: `Enquiry acknowledgement | ${lead.leadCode} | ${lead.subject}`,
      body: `Dear ${lead.contactName},\nThank you for contacting ${lead.businessUnit}. Your reference is ${lead.leadCode}.`,
    });
  }
  if (cfg.assign) {
    await queueEmail({
      dedupKey: `coord-alert:${lead.leadCode}`,
      type: 'Assignment required',
      leadCode: lead.leadCode,
      to: cfg.managerEmail,
      subject: `Assignment required | ${lead.leadCode} | ${lead.subject}`,
      body: `${lead.leadCode} (${lead.companyName}) is awaiting assignment.`,
    });
  }

  await autoRouteSingleLead(lead, false);
  const fresh = await LeadModel.findById(lead._id).lean();
  res.status(201).json({ result: 'Accepted', lead: serializeLead(fresh!) });
});

automationRouter.get('/digest-preview', requireRoles('Admin', 'Management'), async (_req, res) => {
  const text = await generateManagementDigestText();
  res.json({ text });
});

// Integration Health subpage data (no raw secrets ever returned)
automationRouter.get('/integrations/health', requireRoles('Admin'), async (_req, res) => {
  const [sigFailures, failedComms, queuedComms, lastRun, recentEvents] = await Promise.all([
    InboundEventModel.countDocuments({ result: 'SignatureFailed' }),
    CommunicationModel.find({ status: 'failed' }).sort({ updatedAt: -1 }).limit(20).lean(),
    CommunicationModel.countDocuments({ status: 'queued' }),
    AutomationRunModel.findOne().sort({ createdAt: -1 }).lean(),
    InboundEventModel.find().sort({ createdAt: -1 }).limit(10).lean(),
  ]);

  res.json({
    flags: {
      DEMO_MODE: env.demoMode,
      LIVE_EMAIL_ENABLED: env.liveEmailEnabled,
      LIVE_WHATSAPP_ENABLED: env.liveWhatsAppEnabled,
      LIVE_INTEGRATIONS_ENABLED: env.liveIntegrationsEnabled,
      EMAIL_PROVIDER: env.emailProvider,
      STORAGE_PROVIDER: env.storageProvider,
    },
    providers: [
      {
        name: 'Website / Elementor Webhooks',
        endpoint: '/api/v1/webhooks/website/:siteKey',
        mode: env.liveIntegrationsEnabled ? 'Live' : 'Sandbox',
        configured: Boolean(env.websiteSecrets.onepws),
        status: env.liveIntegrationsEnabled ? 'Connected' : 'Sandbox ready',
      },
      {
        name: 'Email Relay (SMTP / Mock)',
        endpoint: env.emailProvider === 'smtp' ? `${env.smtpHost || 'Not set'}:${env.smtpPort}` : 'Local Sandbox',
        mode: env.liveEmailEnabled ? 'Live' : 'Sandbox (OFF)',
        configured: Boolean(env.smtpHost && env.smtpUser && env.smtpPass),
        status: env.liveEmailEnabled ? 'Live' : 'Sandbox',
      },
      {
        name: 'Google Ads Lead Forms',
        endpoint: '/api/v1/webhooks/google-ads',
        mode: env.liveIntegrationsEnabled ? 'Live' : 'Sandbox',
        configured: Boolean(env.googleAdsWebhookKey),
        status: 'Not connected',
      },
      {
        name: 'Gmail / Google Workspace Push',
        endpoint: 'Google Cloud Pub/Sub',
        mode: 'Read-only OAuth',
        configured: Boolean(process.env.GMAIL_OAUTH_CLIENT_ID),
        status: 'Not connected',
      },
      {
        name: 'Meta / WhatsApp Business API',
        endpoint: '/api/v1/webhooks/whatsapp',
        mode: env.liveWhatsAppEnabled ? 'Live' : 'Sandbox (OFF)',
        configured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
        status: 'Not connected',
      },
      {
        name: 'Salesforce / SAP Read-Only Sync',
        endpoint: 'Scheduled API / CSV Staging',
        mode: 'Read-only',
        configured: Boolean(process.env.SALESFORCE_CLIENT_ID || process.env.SAP_BASE_URL),
        status: 'CSV fallback active',
      },
    ],
    metrics: {
      signatureFailures: sigFailures,
      queueBacklog: queuedComms,
      failedJobsCount: failedComms.length,
      lastAutomationRunAt: lastRun?.createdAt || null,
    },
    failedJobs: failedComms.map((c) => ({
      id: String(c._id),
      type: c.type,
      to: c.to,
      leadCode: c.leadCode,
      attempts: c.attempts,
      error: c.providerResponse,
      updatedAt: c.updatedAt,
    })),
    recentEvents,
  });
});
