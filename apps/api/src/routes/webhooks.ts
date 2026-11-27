import crypto from 'node:crypto';
import { Router } from 'express';
import { MARKETERS, getProductBucket, webhookInboundSchema } from '@onepws/shared';
import { env } from '../config/env.js';
import { LeadModel } from '../models/Lead.js';
import {
  CommunicationModel,
  InboundEventModel,
  SuppressionModel,
} from '../models/Entities.js';
import {
  autoRouteSingleLead,
  getNextLeadCode,
  getSystemConfig,
} from '../services/automation.js';
import { queueEmail } from '../services/email.js';
import { recordAudit } from '../services/audit.js';

export const webhooksRouter = Router();

function verifyHmacSignature(secret: string, rawBody: string, signatureHeader: string): boolean {
  if (!secret || !signatureHeader) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = signatureHeader.replace(/^sha256=/, '').trim();
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}

// POST /api/v1/webhooks/website/:siteKey (Elementor / website forms)
webhooksRouter.post('/website/:siteKey', async (req, res) => {
  const siteKey = String(req.params.siteKey || '').toLowerCase();
  const secret = env.websiteSecrets[siteKey];
  if (!secret) {
    res.status(404).json({ error: { code: 'UNKNOWN_SITE_KEY', message: 'Unknown website key' } });
    return;
  }

  const rawBody = (req as any).rawBody || JSON.stringify(req.body || {});
  const signature = String(req.headers['x-onepws-signature'] || '');
  const timestamp = String(req.headers['x-onepws-timestamp'] || '');

  // Timestamp replay prevention (5-minute window when provided)
  if (timestamp) {
    const tsMs = Number(timestamp) * (timestamp.length <= 10 ? 1000 : 1);
    if (Number.isNaN(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) {
      await InboundEventModel.create({
        provider: `website:${siteKey}`,
        eventId: String(req.body?.eventId || 'replay-blocked'),
        result: 'SignatureFailed',
        reason: 'Webhook timestamp outside replay window',
      });
      res.status(401).json({ error: { code: 'REPLAY_DETECTED', message: 'Stale webhook timestamp' } });
      return;
    }
  }

  const signPayload = timestamp ? `${timestamp}.${rawBody}` : rawBody;
  if (!verifyHmacSignature(secret, signPayload, signature)) {
    await InboundEventModel.create({
      provider: `website:${siteKey}`,
      eventId: String(req.body?.eventId || 'invalid-sig'),
      result: 'SignatureFailed',
      reason: 'Invalid HMAC signature',
    });
    res.status(401).json({ error: { code: 'INVALID_SIGNATURE', message: 'Invalid webhook signature' } });
    return;
  }

  const parsed = webhookInboundSchema.safeParse(req.body);
  if (!parsed.success) {
    await InboundEventModel.create({
      provider: `website:${siteKey}`,
      eventId: String(req.body?.eventId || 'invalid-payload'),
      result: 'Rejected',
      reason: 'Schema validation failed',
    });
    res.status(400).json({ error: { code: 'INVALID_PAYLOAD', details: parsed.error.flatten() } });
    return;
  }

  const d = parsed.data;
  const businessUnit =
    d.businessUnit ||
    d.company ||
    (siteKey === 'wmspl' ? 'WMSPL' : siteKey === 'pwsfloor' ? 'PWS Floor' : 'ONEPWS');
  const companyName = d.companyName || d.client || 'Website Prospect';
  const contactName = d.contactName || d.contact || 'Website Contact';
  const enquiryGroup = d.enquiryGroup || d.group || 'Domestic';

  const existing = await InboundEventModel.findOne({
    provider: `website:${siteKey}`,
    eventId: d.eventId,
    result: 'Accepted',
  }).lean();
  if (existing) {
    await InboundEventModel.create({
      provider: `website:${siteKey}`,
      eventId: d.eventId,
      result: 'Duplicate',
      leadCode: existing.leadCode,
      reason: 'Duplicate webhook event ID ignored',
    });
    res.status(200).json({ ok: true, status: 'duplicate', leadCode: existing.leadCode });
    return;
  }

  const leadCode = await getNextLeadCode();
  const todayStr = new Date().toISOString().slice(0, 10);
  const email = (d.email || '').toLowerCase();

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
    normalizedPhone: (d.phone || '').replace(/\D/g, ''),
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
    utmTerm: d.utmTerm || null,
    utmContent: d.utmContent || null,
    landingPage: d.landingPage || null,
    clickId: d.clickId || null,
    consentStatus: d.consent ? 'granted' : 'unknown',
    lastMeaningfulActivityAt: new Date(),
    createdBy: `webhook:${siteKey}`,
    updatedBy: `webhook:${siteKey}`,
  });

  await InboundEventModel.create({
    provider: `website:${siteKey}`,
    eventId: d.eventId,
    result: 'Accepted',
    leadCode: lead.leadCode,
    reason: 'Verified website webhook accepted',
  });

  await recordAudit({
    action: 'Webhook lead captured',
    leadCode: lead.leadCode,
    detail: `website:${siteKey} (${d.eventId})`,
    source: 'webhook',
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
      body: `Website enquiry ${lead.leadCode} (${lead.companyName}) is awaiting assignment.`,
    });
  }

  await autoRouteSingleLead(lead, false);
  res.status(201).json({ ok: true, status: 'accepted', leadCode: lead.leadCode });
});

// POST /api/v1/webhooks/email-events (delivery/bounce/complaint updates with HMAC verification)
webhooksRouter.post('/email-events', async (req, res) => {
  const rawBody = (req as any).rawBody || JSON.stringify(req.body || {});
  const signature = String(req.headers['x-onepws-signature'] || '');
  if (!verifyHmacSignature(env.emailWebhookSecret, rawBody, signature)) {
    res.status(401).json({ error: { code: 'INVALID_SIGNATURE', message: 'Invalid signature' } });
    return;
  }

  const { eventId, providerMessageId, eventType, recipient } = req.body || {};
  if (!eventId || !eventType) {
    res.status(400).json({ error: { code: 'INVALID_PAYLOAD', message: 'eventId and eventType required' } });
    return;
  }

  const seen = await InboundEventModel.findOne({
    provider: 'email-events',
    eventId,
    result: 'Accepted',
  }).lean();
  if (seen) {
    res.json({ ok: true, status: 'duplicate' });
    return;
  }

  const statusMap: Record<string, string> = {
    delivered: 'delivered',
    bounced: 'bounced',
    failed: 'failed',
    complaint: 'complaint',
    sent: 'sent',
  };
  const nextStatus = statusMap[String(eventType).toLowerCase()];
  if (nextStatus && providerMessageId) {
    await CommunicationModel.updateOne(
      { providerMessageId },
      { $set: { status: nextStatus } }
    );
  }
  if (['bounced', 'complaint'].includes(nextStatus) && recipient) {
    await SuppressionModel.updateOne(
      { channel: 'email', address: String(recipient).toLowerCase() },
      { $setOnInsert: { reason: nextStatus } },
      { upsert: true }
    );
  }

  await InboundEventModel.create({
    provider: 'email-events',
    eventId,
    result: 'Accepted',
    reason: `Email delivery event: ${eventType}`,
  });

  res.json({ ok: true });
});

// GET /api/v1/webhooks/whatsapp (Meta verification challenge)
webhooksRouter.get('/whatsapp', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  if (mode === 'subscribe' && token === env.metaVerifyToken) {
    res.status(200).send(challenge);
    return;
  }
  res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Invalid verify token' } });
});
