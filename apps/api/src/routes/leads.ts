import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { fileTypeFromBuffer } from 'file-type';
import { parse as parseCsv } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import {
  BUSINESS_UNITS,
  LEGACY_ORIGINAL_FIELDS,
  MARKETERS,
  computeReadinessScore,
  createLeadSchema,
  deriveLeadStatus,
  derivePipelineLane,
  formatMonthYear,
  getProductBucket,
  inrToMinor,
  isLeadOpen,
  minorToINR,
  normalizeDateString,
  normalizeHeader,
  normalizeSource,
  parseAmountINR,
  updateLeadSchema,
} from '@onepws/shared';
import {
  buildLeadScopeFilter,
  canUserAccessLead,
  requireAuth,
  requirePermission,
  requireRoles,
} from '../middleware/auth.js';
import { LeadModel, type ILead } from '../models/Lead.js';
import { UserModel } from '../models/User.js';
import {
  AuditLogModel,
  CommunicationModel,
  ImportBatchModel,
  TaskModel,
} from '../models/Entities.js';
import { buildLeadQueryFilter, filterByDerivedStatus } from '../services/reporting.js';
import {
  autoRouteSingleLead,
  closeLeadOpenTasks,
  getNextLeadCode,
  getSystemConfig,
  handleLeadAssigned,
} from '../services/automation.js';
import { queueEmail } from '../services/email.js';
import { recordAudit } from '../services/audit.js';
import {
  deleteStoredAttachment,
  getAttachmentStreamOrUrl,
  saveAttachmentBuffer,
} from '../services/storage.js';

export const leadsRouter = Router();
leadsRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB max
});

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/csv',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const SALES_EDITABLE_FIELDS = new Set([
  'leadStage',
  'closeStatus',
  'sapEnquiryNo',
  'potentialValue',
  'stageChangeDate',
  'finalOrderValue',
  'lossReason',
  'lostRemarks',
  'nextFollowUpDate',
  'proposalRef',
  'version',
]);

const MARKETING_RESTRICTED_FIELDS = new Set([
  'closeStatus',
  'finalOrderValue',
  'lossReason',
  'lostRemarks',
  'sapEnquiryNo',
]);

export function serializeLead(l: ILead | Record<string, any>) {
  const potentialValue = minorToINR(l.potentialValueMinor);
  const finalOrderValue = minorToINR(l.finalOrderValueMinor);
  const derivedStatus = deriveLeadStatus(l);
  const readiness = computeReadinessScore({
    email: l.email,
    phone: l.phone,
    companyName: l.companyName,
    subject: l.subject,
    region: l.region,
    priority: l.priority,
    potentialValue,
  });

  return {
    id: String(l._id),
    leadCode: l.leadCode,
    receivedDate: l.receivedDate,
    monthYear: formatMonthYear(String(l.receivedDate || '').slice(0, 7)),
    enquiryGroup: l.enquiryGroup,
    businessUnit: l.businessUnit,
    source: l.source,
    enteredByName: l.enteredByName,
    ownerName: l.ownerName || '',
    product: l.product,
    productBucket: l.productBucket || getProductBucket(l.product),
    companyName: l.companyName,
    contactName: l.contactName,
    designation: l.designation || '',
    email: l.email || '',
    phone: l.phone || '',
    subject: l.subject,
    description: l.description || '',
    forwardingStatus: l.forwardingStatus,
    rejectionRemark: l.rejectionRemark || '',
    leadStage: l.leadStage || '',
    closeStatus: l.closeStatus || null,
    sapEnquiryNo: l.sapEnquiryNo || '',
    potentialValue,
    stageChangeDate: l.stageChangeDate || '',
    finalOrderValue,
    lossReason: l.lossReason || '',
    lostRemarks: l.lostRemarks || '',
    region: l.region || 'Other / Unspecified',
    country: l.country || '',
    state: l.state || '',
    city: l.city || '',
    priority: l.priority || 'Normal',
    nextFollowUpDate: l.nextFollowUpDate || '',
    proposalRef: l.proposalRef || '',
    handoffStatus: l.handoffStatus || null,
    handoffRemark: l.handoffRemark || '',
    eventId: l.eventId || null,
    utmSource: l.utmSource || null,
    utmMedium: l.utmMedium || null,
    utmCampaign: l.utmCampaign || null,
    landingPage: l.landingPage || null,
    consentStatus: l.consentStatus || 'unknown',
    assignedAt: l.assignedAt || null,
    firstContactAt: l.firstContactAt || null,
    lastMeaningfulActivityAt: l.lastMeaningfulActivityAt || null,
    notes: l.notes || [],
    attachments: l.attachments || [],
    status: derivedStatus,
    lane: derivePipelineLane(l),
    readiness,
    version: l.version || 1,
    isDemoSeed: Boolean(l.isDemoSeed),
    createdAt: l.createdAt,
    updatedAt: l.updatedAt,
  };
}

// GET /api/v1/leads
leadsRouter.get('/', async (req, res) => {
  const scope = buildLeadScopeFilter(req.user!);
  const filter = buildLeadQueryFilter(scope, req.query as Record<string, unknown>);
  const sortKey = String(req.query.sortKey || 'receivedDate');
  const sortDir = String(req.query.sortDir || 'desc') === 'asc' ? 1 : -1;
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(2000, Math.max(1, Number(req.query.limit || 20)));
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';

  const sortMap: Record<string, string> = {
    id: 'leadCode',
    leadCode: 'leadCode',
    date: 'receivedDate',
    receivedDate: 'receivedDate',
    client: 'companyName',
    companyName: 'companyName',
    potential: 'potentialValueMinor',
  };
  const mongoSortField = sortMap[sortKey] || 'receivedDate';

  let allMatching = await LeadModel.find(filter)
    .sort({ [mongoSortField]: sortDir, leadCode: sortDir })
    .lean();

  if (statusFilter) {
    allMatching = filterByDerivedStatus(allMatching as unknown as ILead[], statusFilter) as any;
  }

  const total = allMatching.length;
  const start = (page - 1) * limit;
  const items = allMatching.slice(start, start + limit).map(serializeLead);

  res.json({
    items,
    total,
    page,
    limit,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  });
});

// GET /api/v1/leads/:codeOrId
leadsRouter.get('/:codeOrId', async (req, res) => {
  const param = String(req.params.codeOrId);
  const query = param.startsWith('L-') ? { leadCode: param } : { _id: param };
  const lead = await LeadModel.findOne({ ...query, archivedAt: null }).lean();

  if (!lead) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Enquiry not found' } });
    return;
  }
  if (!canUserAccessLead(req.user!, lead)) {
    res.status(403).json({
      error: { code: 'FORBIDDEN', message: 'You do not have access to this enquiry' },
    });
    return;
  }

  const [tasks, emails, audits] = await Promise.all([
    TaskModel.find({ leadCode: lead.leadCode }).sort({ dueDate: 1 }).lean(),
    CommunicationModel.find({
      leadCode: lead.leadCode,
      ...(req.user!.role !== 'Admin' && req.user!.role !== 'Management'
        ? { type: { $ne: 'Daily management digest' } }
        : {}),
    })
      .sort({ createdAt: -1 })
      .lean(),
    AuditLogModel.find({ leadCode: lead.leadCode }).sort({ createdAt: -1 }).limit(50).lean(),
  ]);

  res.json({
    lead: serializeLead(lead),
    tasks,
    emails,
    audits,
  });
});

// POST /api/v1/leads
leadsRouter.post(
  '/',
  requireRoles('Admin', 'Marketing', 'Coordinator'),
  async (req, res) => {
    const parsed = createLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
      return;
    }
    const d = parsed.data;

    // Duplicate check (email/phone + product)
    const normalizedPhone = (d.phone || '').replace(/\D/g, '');
    if (!d.forceDuplicate && (d.email || normalizedPhone)) {
      const dupeOr: Record<string, unknown>[] = [];
      if (d.email) dupeOr.push({ email: d.email.toLowerCase() });
      if (normalizedPhone) dupeOr.push({ normalizedPhone });
      const dupe = await LeadModel.findOne({
        archivedAt: null,
        product: d.product,
        $or: dupeOr,
      }).lean();
      if (dupe) {
        res.status(409).json({
          error: {
            code: 'POSSIBLE_DUPLICATE',
            message: `Possible duplicate enquiry ${dupe.leadCode} (${dupe.companyName})`,
            duplicateLeadCode: dupe.leadCode,
          },
        });
        return;
      }
    }

    const canAssign = ['Admin', 'Coordinator'].includes(req.user!.role);
    let ownerName = '';
    let ownerId = null;
    if (canAssign && d.ownerName) {
      const ownerDoc = await UserModel.findOne({ name: d.ownerName, active: true }).lean();
      if (ownerDoc) {
        ownerName = ownerDoc.name;
        ownerId = ownerDoc._id;
      }
    }

    const forwardingStatus =
      d.forwardingStatus === 'Rejected'
        ? 'Rejected'
        : ownerName
          ? 'Done'
          : 'Pending';

    if (forwardingStatus === 'Rejected' && !d.rejectionRemark) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Rejection remark is required when rejected' },
      });
      return;
    }

    const leadCode = await getNextLeadCode();
    const lead = await LeadModel.create({
      leadCode,
      receivedDate: d.receivedDate,
      receivedAtUTC: new Date(`${d.receivedDate}T06:30:00.000Z`),
      enquiryGroup: d.enquiryGroup,
      businessUnit: d.businessUnit,
      source: normalizeSource(d.source),
      enteredByName: d.enteredByName || req.user!.name || MARKETERS[0],
      enteredById: req.user!.id,
      ownerName,
      ownerId,
      product: d.product,
      productBucket: getProductBucket(d.product),
      companyName: d.companyName,
      normalizedCompanyName: d.companyName.trim().toLowerCase(),
      contactName: d.contactName,
      designation: d.designation || '',
      email: (d.email || '').toLowerCase(),
      phone: d.phone || '',
      normalizedPhone,
      subject: d.subject,
      description: d.description || '',
      forwardingStatus,
      rejectionRemark: d.rejectionRemark || '',
      leadStage: d.leadStage || 'New',
      closeStatus: null,
      sapEnquiryNo: d.sapEnquiryNo || '',
      potentialValueMinor: inrToMinor(d.potentialValue || 0),
      stageChangeDate: d.stageChangeDate || '',
      finalOrderValueMinor: 0,
      region: d.region || 'Other / Unspecified',
      country: d.country || (d.enquiryGroup === 'Domestic' ? 'India' : ''),
      state: d.state || '',
      city: d.city || '',
      priority: d.priority || 'Normal',
      nextFollowUpDate: d.nextFollowUpDate || '',
      utmSource: d.utmSource || null,
      utmMedium: d.utmMedium || null,
      utmCampaign: d.utmCampaign || null,
      landingPage: d.landingPage || null,
      consentStatus: d.consentStatus || 'unknown',
      lastMeaningfulActivityAt: new Date(),
      createdBy: req.user!.name,
      updatedBy: req.user!.name,
    });

    await recordAudit({
      actor: req.user,
      action: 'Enquiry created',
      leadCode: lead.leadCode,
      detail: `${lead.businessUnit} · ${lead.product} · ${lead.source}`,
      requestId: req.requestId,
    });

    const cfg = await getSystemConfig();
    if (cfg.ack && lead.email && lead.consentStatus !== 'opted_out') {
      await queueEmail({
        dedupKey: `ack:${lead.leadCode}`,
        type: 'Enquiry acknowledgement',
        leadCode: lead.leadCode,
        to: lead.email,
        subject: `Enquiry acknowledgement | ${lead.leadCode} | ${lead.subject}`,
        body: `Dear ${lead.contactName},\nThank you for contacting ${lead.businessUnit}. We have received your enquiry (${lead.leadCode}). Our team will be in touch.`,
      });
    }
    if (cfg.assign && !lead.ownerName) {
      await queueEmail({
        dedupKey: `coord-alert:${lead.leadCode}`,
        type: 'Assignment required',
        leadCode: lead.leadCode,
        to: cfg.managerEmail,
        subject: `Assignment required | ${lead.leadCode} | ${lead.subject}`,
        body: `New enquiry ${lead.leadCode} (${lead.companyName}) is awaiting regional assignment.`,
      });
    }

    if (lead.ownerName && lead.forwardingStatus === 'Done') {
      await handleLeadAssigned(lead);
    } else {
      await autoRouteSingleLead(lead, false);
    }

    const fresh = await LeadModel.findById(lead._id).lean();
    res.status(201).json({ lead: serializeLead(fresh!) });
  }
);

// PATCH /api/v1/leads/:codeOrId
leadsRouter.patch(
  '/:codeOrId',
  requireRoles('Admin', 'Marketing', 'Coordinator', 'Sales', 'RegionalManager'),
  async (req, res) => {
    const param = String(req.params.codeOrId);
    const query = param.startsWith('L-') ? { leadCode: param } : { _id: param };
    const lead = await LeadModel.findOne({ ...query, archivedAt: null });

    if (!lead) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Enquiry not found' } });
      return;
    }
    if (!canUserAccessLead(req.user!, lead)) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'You cannot modify another owner\'s enquiry' },
      });
      return;
    }

    const parsed = updateLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
      return;
    }

    const d = parsed.data;
    const userRole = req.user!.role;

    // Role-specific field authorization
    if (userRole === 'Sales') {
      const forbidden = Object.keys(req.body).filter((k) => !SALES_EDITABLE_FIELDS.has(k));
      if (forbidden.length > 0) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN_FIELDS',
            message: `Sales role cannot modify marketing/assignment fields: ${forbidden.join(', ')}`,
          },
        });
        return;
      }
    }

    if (userRole === 'Marketing') {
      const forbidden = Object.keys(req.body).filter((k) => MARKETING_RESTRICTED_FIELDS.has(k));
      if (forbidden.length > 0) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN_FIELDS',
            message: `Marketing role cannot edit sales closure/SAP fields: ${forbidden.join(', ')}`,
          },
        });
        return;
      }
    }

    if (d.version !== undefined && d.version !== lead.version) {
      res.status(409).json({
        error: {
          code: 'VERSION_CONFLICT',
          message: 'This enquiry was modified by another user. Refresh and try again.',
        },
      });
      return;
    }

    // Reopening a closed enquiry requires Admin/Coordinator + reason
    if (lead.closeStatus && d.closeStatus === null) {
      if (!['Admin', 'Coordinator'].includes(userRole) || !d.reopenReason) {
        res.status(403).json({
          error: {
            code: 'REOPEN_PRIVILEGED',
            message: 'Reopening a closed enquiry requires Admin or Coordinator role and a reason.',
          },
        });
        return;
      }
    }

    const effectiveClose = d.closeStatus !== undefined ? d.closeStatus : lead.closeStatus;
    const effectiveLoss = d.lossReason !== undefined ? d.lossReason : lead.lossReason;
    const effectiveFinal =
      d.finalOrderValue !== undefined ? d.finalOrderValue : minorToINR(lead.finalOrderValueMinor);
    const effectiveForward = d.forwardingStatus ?? lead.forwardingStatus;
    const effectiveReject = d.rejectionRemark ?? lead.rejectionRemark;

    if (effectiveClose === 'Closed Lost' && !effectiveLoss) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Select a reason for loss.' },
      });
      return;
    }
    if (effectiveClose === 'Closed Won' && !(effectiveFinal > 0)) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Enter a final order value > 0 for Closed Won.' },
      });
      return;
    }
    if (effectiveForward === 'Rejected' && !effectiveReject) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Enter a rejection reason.' },
      });
      return;
    }

    const before = {
      ownerName: lead.ownerName,
      forwardingStatus: lead.forwardingStatus,
      leadStage: lead.leadStage,
      closeStatus: lead.closeStatus,
    };

    const previousOwner = lead.ownerName;
    const previousStage = lead.leadStage;
    const previousClose = lead.closeStatus;

    if (d.receivedDate !== undefined) {
      lead.receivedDate = d.receivedDate;
      lead.receivedAtUTC = new Date(`${d.receivedDate}T06:30:00.000Z`);
    }
    if (d.businessUnit !== undefined) lead.businessUnit = d.businessUnit;
    if (d.product !== undefined) {
      lead.product = d.product;
      lead.productBucket = getProductBucket(d.product);
    }
    if (d.source !== undefined) lead.source = d.source;
    if (d.enquiryGroup !== undefined) lead.enquiryGroup = d.enquiryGroup;
    if (d.region !== undefined) lead.region = d.region;
    if (d.country !== undefined) lead.country = d.country;
    if (d.state !== undefined) lead.state = d.state;
    if (d.city !== undefined) lead.city = d.city;
    if (d.priority !== undefined) lead.priority = d.priority;
    if (d.companyName !== undefined) {
      lead.companyName = d.companyName;
      lead.normalizedCompanyName = d.companyName.trim().toLowerCase();
    }
    if (d.contactName !== undefined) lead.contactName = d.contactName;
    if (d.designation !== undefined) lead.designation = d.designation;
    if (d.email !== undefined) lead.email = d.email.toLowerCase();
    if (d.phone !== undefined) {
      lead.phone = d.phone;
      lead.normalizedPhone = d.phone.replace(/\D/g, '');
    }
    if (d.subject !== undefined) lead.subject = d.subject;
    if (d.description !== undefined) lead.description = d.description;
    if (d.forwardingStatus !== undefined) lead.forwardingStatus = d.forwardingStatus;
    if (d.rejectionRemark !== undefined) lead.rejectionRemark = d.rejectionRemark;
    if (d.leadStage !== undefined) lead.leadStage = d.leadStage;
    if (d.closeStatus !== undefined) lead.closeStatus = d.closeStatus;
    if (d.sapEnquiryNo !== undefined) lead.sapEnquiryNo = d.sapEnquiryNo;
    if (d.potentialValue !== undefined) lead.potentialValueMinor = inrToMinor(d.potentialValue);
    if (d.finalOrderValue !== undefined) lead.finalOrderValueMinor = inrToMinor(d.finalOrderValue);
    if (d.lossReason !== undefined) lead.lossReason = d.lossReason;
    if (d.lostRemarks !== undefined) lead.lostRemarks = d.lostRemarks;
    if (d.nextFollowUpDate !== undefined) lead.nextFollowUpDate = d.nextFollowUpDate;
    if (d.stageChangeDate !== undefined) lead.stageChangeDate = d.stageChangeDate;

    if (d.ownerName !== undefined && ['Admin', 'Coordinator'].includes(userRole)) {
      if (d.ownerName) {
        const ownerDoc = await UserModel.findOne({ name: d.ownerName, active: true }).lean();
        if (!ownerDoc) {
          res.status(400).json({ error: { code: 'INVALID_OWNER', message: 'Active sales owner not found' } });
          return;
        }
        lead.ownerName = ownerDoc.name;
        lead.ownerId = ownerDoc._id;
      } else {
        lead.ownerName = '';
        lead.ownerId = null;
      }
    }

    if (lead.leadStage !== previousStage || lead.closeStatus !== previousClose) {
      lead.stageChangeDate = new Date().toISOString().slice(0, 10);
    }

    lead.lastMeaningfulActivityAt = new Date();
    lead.version += 1;
    lead.updatedBy = req.user!.name;
    await lead.save();

    await recordAudit({
      actor: req.user,
      action: 'Enquiry updated',
      leadCode: lead.leadCode,
      detail: lead.closeStatus || lead.leadStage || lead.forwardingStatus,
      before,
      after: {
        ownerName: lead.ownerName,
        forwardingStatus: lead.forwardingStatus,
        leadStage: lead.leadStage,
        closeStatus: lead.closeStatus,
      },
      requestId: req.requestId,
    });

    if (lead.ownerName && lead.ownerName !== previousOwner) {
      await handleLeadAssigned(lead, previousOwner);
    }

    if (lead.closeStatus || lead.forwardingStatus === 'Rejected') {
      await closeLeadOpenTasks(lead);
    }

    if (lead.closeStatus && lead.closeStatus !== previousClose) {
      const cfg = await getSystemConfig();
      await queueEmail({
        dedupKey: `close:${lead.leadCode}:${lead.closeStatus}:${lead.version}`,
        type: `Opportunity ${lead.closeStatus}`,
        leadCode: lead.leadCode,
        to: cfg.managerEmail,
        subject: `Opportunity ${lead.closeStatus} | ${lead.leadCode} | ${lead.companyName}`,
        body: `${lead.leadCode}: ${lead.companyName} | ${lead.closeStatus} | Final order: ₹${minorToINR(lead.finalOrderValueMinor).toLocaleString('en-IN')}`,
      });
    }

    res.json({ lead: serializeLead(lead) });
  }
);

// POST /api/v1/leads/:codeOrId/first-contact
leadsRouter.post(
  '/:codeOrId/first-contact',
  requireRoles('Admin', 'Sales', 'Coordinator'),
  async (req, res) => {
    const param = String(req.params.codeOrId);
    const query = param.startsWith('L-') ? { leadCode: param } : { _id: param };
    const lead = await LeadModel.findOne({ ...query, archivedAt: null });

    if (!lead) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Enquiry not found' } });
      return;
    }
    if (!canUserAccessLead(req.user!, lead)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
      return;
    }
    if (!lead.ownerName || !isLeadOpen(lead)) {
      res.status(400).json({ error: { code: 'INVALID_STATE', message: 'Lead must be open and assigned' } });
      return;
    }

    if (!lead.firstContactAt) {
      lead.firstContactAt = new Date();
      if (!lead.leadStage || lead.leadStage === 'New') {
        lead.leadStage = 'Contacted';
      }
      lead.stageChangeDate = new Date().toISOString().slice(0, 10);
      lead.lastMeaningfulActivityAt = new Date();
      lead.version += 1;
      await lead.save();

      await TaskModel.updateMany(
        { leadCode: lead.leadCode, kind: 'first-contact', done: false },
        { $set: { done: true, completedAt: new Date() } }
      );

      await recordAudit({
        actor: req.user,
        action: 'First response recorded',
        leadCode: lead.leadCode,
        detail: `Recorded by ${req.user!.name}`,
        requestId: req.requestId,
      });
    }

    res.json({ lead: serializeLead(lead) });
  }
);

// POST /api/v1/leads/:codeOrId/notes
leadsRouter.post(
  '/:codeOrId/notes',
  requireRoles('Admin', 'Marketing', 'Coordinator', 'Sales', 'RegionalManager'),
  async (req, res) => {
    const text = String(req.body?.text || '').trim();
    const kind = ['note', 'call', 'meeting', 'email'].includes(req.body?.kind)
      ? req.body.kind
      : 'note';
    const outcome = String(req.body?.outcome || '').trim();
    if (!text) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Note text is required' } });
      return;
    }

    const param = String(req.params.codeOrId);
    const query = param.startsWith('L-') ? { leadCode: param } : { _id: param };
    const lead = await LeadModel.findOne({ ...query, archivedAt: null });

    if (!lead) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Enquiry not found' } });
      return;
    }
    if (!canUserAccessLead(req.user!, lead)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
      return;
    }

    const note = {
      id: crypto.randomBytes(6).toString('hex'),
      date: new Date(),
      actorName: req.user!.name,
      actorId: req.user!.id,
      kind,
      outcome,
      text: text.slice(0, 4000),
    };
    lead.notes.unshift(note);
    lead.lastMeaningfulActivityAt = new Date();
    lead.updatedBy = req.user!.name;
    await lead.save();

    await recordAudit({
      actor: req.user,
      action: `Activity (${kind}) added`,
      leadCode: lead.leadCode,
      detail: text.slice(0, 140),
      requestId: req.requestId,
    });

    res.status(201).json({ note, lead: serializeLead(lead) });
  }
);

// POST /api/v1/leads/:codeOrId/attachments
leadsRouter.post(
  '/:codeOrId/attachments',
  requireRoles('Admin', 'Marketing', 'Coordinator', 'Sales'),
  upload.single('file'),
  async (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: { code: 'NO_FILE', message: 'No file uploaded' } });
      return;
    }

    const param = String(req.params.codeOrId);
    const query = param.startsWith('L-') ? { leadCode: param } : { _id: param };
    const lead = await LeadModel.findOne({ ...query, archivedAt: null });
    if (!lead) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Enquiry not found' } });
      return;
    }
    if (!canUserAccessLead(req.user!, lead)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
      return;
    }

    // Magic-byte MIME verification
    const detected = await fileTypeFromBuffer(file.buffer);
    const effectiveMime = detected?.mime || file.mimetype;
    if (!ALLOWED_MIME_TYPES.has(effectiveMime)) {
      res.status(400).json({
        error: {
          code: 'DISALLOWED_FILE_TYPE',
          message: `File type '${effectiveMime}' is not permitted.`,
        },
      });
      return;
    }

    const { storageKey, safeFilename } = await saveAttachmentBuffer({
      leadCode: lead.leadCode,
      originalName: file.originalname,
      mimeType: effectiveMime,
      buffer: file.buffer,
    });

    const att = {
      id: crypto.randomBytes(6).toString('hex'),
      filename: safeFilename,
      mimeType: effectiveMime,
      size: file.size,
      storageKey,
      uploadedBy: req.user!.name,
      uploadedAt: new Date(),
      scanStatus: 'skipped-local' as const,
    };

    lead.attachments.push(att);
    await lead.save();

    await recordAudit({
      actor: req.user,
      action: 'Attachment uploaded',
      leadCode: lead.leadCode,
      detail: `${safeFilename} (${effectiveMime})`,
      requestId: req.requestId,
    });

    res.status(201).json({ attachment: att });
  }
);

// GET /api/v1/leads/:codeOrId/attachments/:attId
leadsRouter.get('/:codeOrId/attachments/:attId', async (req, res) => {
  const param = String(req.params.codeOrId);
  const query = param.startsWith('L-') ? { leadCode: param } : { _id: param };
  const lead = await LeadModel.findOne({ ...query, archivedAt: null }).lean();
  if (!lead) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Enquiry not found' } });
    return;
  }
  if (!canUserAccessLead(req.user!, lead)) {
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
    return;
  }
  const att = (lead.attachments || []).find((a) => a.id === req.params.attId);
  if (!att) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Attachment not found' } });
    return;
  }

  const result = await getAttachmentStreamOrUrl(att.storageKey);
  if (result.type === 'url') {
    res.redirect(result.url);
    return;
  }
  res.setHeader('Content-Type', att.mimeType);
  res.setHeader('Content-Disposition', `attachment; filename="${att.filename}"`);
  res.send(result.buffer);
});

// DELETE /api/v1/leads/:codeOrId/attachments/:attId
leadsRouter.delete(
  '/:codeOrId/attachments/:attId',
  requireRoles('Admin', 'Marketing', 'Coordinator', 'Sales'),
  async (req, res) => {
    const param = String(req.params.codeOrId);
    const query = param.startsWith('L-') ? { leadCode: param } : { _id: param };
    const lead = await LeadModel.findOne({ ...query, archivedAt: null });
    if (!lead) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Enquiry not found' } });
      return;
    }
    if (!canUserAccessLead(req.user!, lead)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
      return;
    }
    const idx = lead.attachments.findIndex((a) => a.id === req.params.attId);
    if (idx === -1) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Attachment not found' } });
      return;
    }
    const [removed] = lead.attachments.splice(idx, 1);
    await lead.save();
    await deleteStoredAttachment(removed.storageKey);

    await recordAudit({
      actor: req.user,
      action: 'Attachment removed',
      leadCode: lead.leadCode,
      detail: removed.filename,
      requestId: req.requestId,
    });
    res.json({ ok: true });
  }
);

// DELETE (Archive) /api/v1/leads/:codeOrId — strictly Admin / leads:delete permission only
leadsRouter.delete('/:codeOrId', requirePermission('leads:delete'), async (req, res) => {
  const param = String(req.params.codeOrId);
  const query = param.startsWith('L-') ? { leadCode: param } : { _id: param };
  const lead = await LeadModel.findOne({ ...query, archivedAt: null });
  if (!lead) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Enquiry not found' } });
    return;
  }
  lead.archivedAt = new Date();
  lead.updatedBy = req.user!.name;
  await lead.save();

  await recordAudit({
    actor: req.user,
    action: 'Enquiry archived',
    leadCode: lead.leadCode,
    detail: 'Soft archived (not hard deleted)',
    requestId: req.requestId,
  });
  res.json({ ok: true });
});

function excelCellToString(val: unknown): string {
  if (val == null) return '';
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    const obj = val as any;
    if (obj.richText && Array.isArray(obj.richText)) {
      return obj.richText.map((r: any) => String(r.text || '')).join('').trim();
    }
    if (obj.text !== undefined) return excelCellToString(obj.text);
    if (obj.result !== undefined) return excelCellToString(obj.result);
    if (obj.hyperlink !== undefined) return String(obj.hyperlink).replace(/^mailto:/i, '').trim();
    return '';
  }
  return String(val).trim();
}

// GET /api/v1/leads/import/template?format=xlsx|csv
leadsRouter.get(
  '/import/template',
  requirePermission('leads:create'),
  async (req, res) => {
    const format = req.query.format === 'csv' ? 'csv' : 'xlsx';
    const headers = LEGACY_ORIGINAL_FIELDS.map(([label]) => label);
    const sampleRow = [
      '',
      new Date().toISOString().slice(0, 10),
      formatMonthYear(new Date().toISOString().slice(0, 7)),
      'Domestic',
      'ONEPWS',
      'SEO / Organic',
      req.user!.name,
      '',
      'CD',
      'Sample Infrastructure Pvt Ltd',
      'Rahul Sharma',
      'Project Manager',
      'rahul@example.com',
      '9876543210',
      'Control Room Console Requirement (6 Operator Desk)',
      'Need 6-seater ergonomic control desk with monitor arms and cable management.',
      'Pending',
      '',
      'New',
      '',
      '',
      '500000',
      '',
      '',
      '',
      '',
      'North India',
      'India',
      'New Delhi',
      'Normal',
      '',
    ];

    if (format === 'xlsx') {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Entry Sheet');
      const headerRow = ws.addRow(headers);
      headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF18181B' } };
      ws.addRow(sampleRow);
      ws.views = [{ state: 'frozen', ySplit: 1 }];
      ws.columns.forEach((col) => {
        col.width = 22;
      });
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', 'attachment; filename="onepws_bulk_leads_template.xlsx"');
      const buf = await wb.xlsx.writeBuffer();
      res.send(Buffer.from(buf));
      return;
    }

    const csv =
      '\ufeff' +
      [headers, sampleRow]
        .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="onepws_bulk_leads_template.csv"');
    res.send(csv);
  }
);

// POST /api/v1/leads/import/dry-run (CSV or XLSX)
leadsRouter.post(
  '/import/dry-run',
  requirePermission('leads:create'),
  upload.single('file'),
  async (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: { code: 'NO_FILE', message: 'Upload a CSV or XLSX file' } });
      return;
    }

    let rows2D: string[][] = [];
    const isXlsx = file.originalname.toLowerCase().endsWith('.xlsx');

    if (isXlsx) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(file.buffer as any);
      const sheet = wb.getWorksheet('Entry Sheet') || wb.worksheets[0];
      if (!sheet) {
        res.status(400).json({ error: { code: 'EMPTY_WORKBOOK', message: 'No worksheet found' } });
        return;
      }
      sheet.eachRow((row) => {
        const vals: string[] = [];
        for (let c = 1; c <= Math.max(row.cellCount, 31); c++) {
          vals.push(excelCellToString(row.getCell(c).value));
        }
        if (vals.some(Boolean)) rows2D.push(vals);
      });
    } else {
      rows2D = parseCsv(file.buffer.toString('utf8').replace(/^\uFEFF/, ''), {
        relax_column_count: true,
        skip_empty_lines: true,
      });
    }

    if (rows2D.length < 2) {
      res.status(400).json({ error: { code: 'EMPTY_FILE', message: 'No data rows found' } });
      return;
    }

    const headers = rows2D[0].map(normalizeHeader);
    const dataRows = rows2D.slice(1);
    const fieldIndex = LEGACY_ORIGINAL_FIELDS.map(([label, key]) => {
      let idx = headers.indexOf(normalizeHeader(label));
      if (idx < 0) idx = headers.indexOf(normalizeHeader(key));
      if (idx < 0 && key === 'leadCode') idx = headers.indexOf('walkingmiracle');
      if (idx < 0 && key === 'ownerName') idx = headers.findIndex((h) => h.includes('salesuser'));
      return idx;
    });

    const [existingLeads, cfg] = await Promise.all([
      LeadModel.find({ archivedAt: null }).select('companyName subject receivedDate').lean(),
      getSystemConfig(),
    ]);
    const allowedUnits = new Set(
      (cfg.businessUnits && cfg.businessUnits.length > 0 ? cfg.businessUnits : [...BUSINESS_UNITS]).map(
        (u) => u.toLowerCase()
      )
    );
    const unitCanonical = new Map(
      (cfg.businessUnits && cfg.businessUnits.length > 0 ? cfg.businessUnits : [...BUSINESS_UNITS]).map(
        (u) => [u.toLowerCase(), u]
      )
    );
    const existingKeys = new Set(
      existingLeads.map((l) => `${l.companyName.toLowerCase()}|${l.subject.toLowerCase()}|${l.receivedDate}`)
    );

    const previewRows: Record<string, unknown>[] = [];
    const errors: { row: number; reason: string }[] = [];
    let duplicateRows = 0;

    dataRows.forEach((row, i) => {
      const obj: Record<string, string> = {};
      LEGACY_ORIGINAL_FIELDS.forEach(([, key], fi) => {
        const idx = fieldIndex[fi];
        obj[key] = idx >= 0 ? String(row[idx] ?? '').trim() : '';
      });

      const receivedDate = normalizeDateString(obj.receivedDate);
      const unitKey = (obj.businessUnit || '').toLowerCase();
      const canonicalUnit = unitCanonical.get(unitKey) || obj.businessUnit;
      const missing: string[] = [];
      if (!receivedDate) missing.push('Enquiry Received Date');
      if (!obj.companyName) missing.push('Company Name');
      if (!obj.subject) missing.push('Enquiry Title/Subject');
      if (!obj.businessUnit) missing.push('Company / Business Unit');
      if (!obj.product) missing.push('Product');
      if (!obj.source) missing.push('Enquiry Source');

      if (missing.length > 0) {
        errors.push({
          row: i + 2,
          reason: `Missing required: ${missing.join(', ')}`,
        });
        return;
      }

      const normalizedSrc = normalizeSource(obj.source);
      const dedupKey = `${obj.companyName.toLowerCase()}|${obj.subject.toLowerCase()}|${receivedDate}`;
      if (existingKeys.has(dedupKey)) {
        duplicateRows++;
        return;
      }
      existingKeys.add(dedupKey);
      previewRows.push({
        ...obj,
        businessUnit: allowedUnits.has(unitKey) ? canonicalUnit : obj.businessUnit,
        source: normalizedSrc,
        receivedDate,
        potentialValue: parseAmountINR(obj.potentialValue),
        finalOrderValue: parseAmountINR(obj.finalOrderValue),
        sourceRowNumber: i + 2,
        rawImportData: {
          originalSource: obj.source,
          ...Object.fromEntries(headers.map((h, idx) => [h, row[idx] ?? ''])),
        },
      });
    });

    const batchId = `IMP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const batch = await ImportBatchModel.create({
      batchId,
      type: 'leads',
      filename: file.originalname,
      status: 'dry_run',
      totalRows: dataRows.length,
      validRows: previewRows.length,
      duplicateRows,
      errorRows: errors.length,
      previewRows,
      rowErrors: errors,
      createdBy: req.user!.name,
    });

    res.json({
      batchId: batch.batchId,
      filename: batch.filename,
      totalRows: batch.totalRows,
      validRows: batch.validRows,
      duplicateRows: batch.duplicateRows,
      errorRows: batch.errorRows,
      errors: batch.rowErrors.slice(0, 50),
      samplePreview: batch.previewRows.slice(0, 15),
    });
  }
);

// POST /api/v1/leads/import/:batchId/commit (fast batch insertMany)
leadsRouter.post(
  '/import/:batchId/commit',
  requirePermission('leads:create'),
  async (req, res) => {
    const batch = await ImportBatchModel.findOne({ batchId: req.params.batchId });
    if (!batch || batch.status !== 'dry_run') {
      res.status(400).json({
        error: { code: 'INVALID_BATCH', message: 'Import batch not found or already committed' },
      });
      return;
    }

    const canAssign =
      req.user!.role === 'Admin' ||
      ['Coordinator'].includes(req.user!.role) ||
      req.user!.permissions.includes('assignments:manage');
    const activeUsers = await UserModel.find({ active: true }).lean();
    const userByName = new Map(activeUsers.map((u) => [u.name.trim().toLowerCase(), u]));
    const cfg = await getSystemConfig();

    const rows = batch.previewRows as Record<string, any>[];
    let seq = cfg.nextLeadSeq || 1;
    const docs: any[] = [];

    for (const r of rows) {
      const leadCode = `L-${String(seq).padStart(4, '0')}`;
      seq++;

      const ownerDoc = canAssign && r.ownerName ? userByName.get(String(r.ownerName).trim().toLowerCase()) : null;
      const ownerName = ownerDoc ? ownerDoc.name : '';
      const ownerId = ownerDoc ? ownerDoc._id : null;
      const src = normalizeSource(r.source);

      docs.push({
        leadCode,
        receivedDate: r.receivedDate,
        receivedAtUTC: new Date(`${r.receivedDate}T06:30:00.000Z`),
        enquiryGroup: r.enquiryGroup === 'Export' ? 'Export' : 'Domestic',
        businessUnit: r.businessUnit,
        source: src,
        enteredByName: r.enteredByName || req.user!.name || MARKETERS[0],
        ownerName,
        ownerId,
        product: r.product,
        productBucket: getProductBucket(r.product),
        companyName: r.companyName,
        normalizedCompanyName: String(r.companyName).trim().toLowerCase(),
        contactName: r.contactName || 'Unknown Contact',
        designation: r.designation || '',
        email: String(r.email || '').toLowerCase(),
        phone: r.phone || '',
        normalizedPhone: String(r.phone || '').replace(/\D/g, ''),
        subject: r.subject,
        description: r.description || '',
        forwardingStatus:
          r.forwardingStatus === 'Rejected' ? 'Rejected' : ownerName ? r.forwardingStatus || 'Done' : 'Pending',
        rejectionRemark: r.rejectionRemark || '',
        leadStage: r.leadStage || 'New',
        closeStatus: ['Closed Won', 'Closed Lost'].includes(r.closeStatus) ? r.closeStatus : null,
        sapEnquiryNo: r.sapEnquiryNo || '',
        potentialValueMinor: inrToMinor(Number(r.potentialValue || 0)),
        stageChangeDate: r.stageChangeDate || '',
        finalOrderValueMinor: inrToMinor(Number(r.finalOrderValue || 0)),
        lossReason: r.lossReason || '',
        lostRemarks: r.lostRemarks || '',
        region: r.region || 'Other / Unspecified',
        country: r.country || (r.enquiryGroup === 'Export' ? '' : 'India'),
        city: r.city || '',
        priority: ['Low', 'Normal', 'High', 'Urgent'].includes(r.priority) ? r.priority : 'Normal',
        isDemoSeed: false,
        sourceBatchId: batch.batchId,
        sourceRowNumber: r.sourceRowNumber,
        rawImportData: r.rawImportData,
        createdBy: req.user!.name,
        updatedBy: req.user!.name,
      });

      if (!cfg.businessUnits.includes(r.businessUnit)) cfg.businessUnits.push(r.businessUnit);
      if (!cfg.sources.includes(src)) cfg.sources.push(src);
      if (!cfg.products.includes(r.product)) cfg.products.push(r.product);
    }

    if (docs.length > 0) {
      await LeadModel.insertMany(docs, { ordered: true });
    }
    cfg.nextLeadSeq = seq;
    await cfg.save();

    batch.status = 'committed';
    batch.committedAt = new Date();
    await batch.save();

    await recordAudit({
      actor: req.user,
      action: 'Lead import committed',
      entityType: 'ImportBatch',
      detail: `${batch.batchId}: ${docs.length} imported, ${batch.duplicateRows} duplicates skipped, ${batch.errorRows} errors`,
      requestId: req.requestId,
    });

    res.json({ ok: true, batchId: batch.batchId, imported: docs.length });
  }
);
