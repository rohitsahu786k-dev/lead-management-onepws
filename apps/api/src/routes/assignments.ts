import { Router } from 'express';
import { assignLeadsSchema, deriveLeadStatus, routingRuleSchema } from '@onepws/shared';
import { buildLeadScopeFilter, requireAuth, requireRoles } from '../middleware/auth.js';
import { LeadModel } from '../models/Lead.js';
import { UserModel } from '../models/User.js';
import { RoutingRuleModel } from '../models/Entities.js';
import {
  autoRouteSingleLead,
  handleLeadAssigned,
  matchRoutingRule,
} from '../services/automation.js';
import { recordAudit } from '../services/audit.js';
import { serializeLead } from './leads.js';

export const assignmentsRouter = Router();
assignmentsRouter.use(requireAuth);

// GET /api/v1/assignments/queue
assignmentsRouter.get('/queue', async (req, res) => {
  const scope = buildLeadScopeFilter(req.user!);
  const all = await LeadModel.find(scope).sort({ receivedDate: -1 }).lean();
  const unassigned = all.filter((l) => deriveLeadStatus(l) === 'Unassigned').map(serializeLead);
  const recentlyForwarded = all
    .filter((l) => l.forwardingStatus === 'Done')
    .slice(0, 8)
    .map(serializeLead);

  const rulesCount = await RoutingRuleModel.countDocuments({ active: true });

  res.json({
    kpis: {
      waiting: unassigned.length,
      forwarded: all.filter((l) => l.forwardingStatus === 'Done').length,
      rejected: all.filter((l) => l.forwardingStatus === 'Rejected').length,
      routingRules: rulesCount,
    },
    unassigned,
    recentlyForwarded,
  });
});

// POST /api/v1/assignments/assign (single or bulk)
assignmentsRouter.post(
  '/assign',
  requireRoles('Admin', 'Coordinator'),
  async (req, res) => {
    const parsed = assignLeadsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
      return;
    }

    const { leadIds, ownerName, region, note } = parsed.data;
    const ownerDoc = await UserModel.findOne({ name: ownerName, active: true, role: 'Sales' }).lean();
    if (!ownerDoc) {
      res.status(400).json({
        error: { code: 'INVALID_OWNER', message: 'Selected sales owner is inactive or not found' },
      });
      return;
    }

    let updatedCount = 0;
    for (const idOrCode of leadIds) {
      const q = idOrCode.startsWith('L-') ? { leadCode: idOrCode } : { _id: idOrCode };
      const lead = await LeadModel.findOne({ ...q, archivedAt: null });
      if (!lead) continue;

      const oldOwner = lead.ownerName;
      lead.ownerName = ownerDoc.name;
      lead.ownerId = ownerDoc._id;
      if (region) lead.region = region;
      lead.forwardingStatus = 'Done';
      lead.lastMeaningfulActivityAt = new Date();
      lead.version += 1;
      lead.updatedBy = req.user!.name;
      await lead.save();

      await recordAudit({
        actor: req.user,
        action: 'Lead assigned',
        leadCode: lead.leadCode,
        detail: `${oldOwner || 'Unassigned'} -> ${ownerDoc.name}${note ? ` · ${note}` : ''}`,
        requestId: req.requestId,
      });

      await handleLeadAssigned(lead, oldOwner);
      updatedCount++;
    }

    res.json({ ok: true, assignedCount: updatedCount });
  }
);

// POST /api/v1/assignments/:leadCode/handoff (Sales accept/reject handoff)
assignmentsRouter.post(
  '/:leadCode/handoff',
  requireRoles('Admin', 'Coordinator', 'Sales'),
  async (req, res) => {
    const decision = req.body?.decision;
    const remark = String(req.body?.remark || '').trim();
    if (!['accepted', 'rejected'].includes(decision)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Decision must be accepted or rejected' } });
      return;
    }
    if (decision === 'rejected' && !remark) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Rejection reason is required' } });
      return;
    }

    const lead = await LeadModel.findOne({ leadCode: req.params.leadCode, archivedAt: null });
    if (!lead) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Lead not found' } });
      return;
    }
    if (req.user!.role === 'Sales' && lead.ownerName !== req.user!.name) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
      return;
    }

    lead.handoffStatus = decision;
    lead.handoffRemark = remark;
    if (decision === 'rejected') {
      // Handoff rejection returns lead to coordinator queue without marking opportunity lost
      lead.ownerName = '';
      lead.ownerId = null;
      lead.forwardingStatus = 'Pending';
    }
    lead.version += 1;
    await lead.save();

    await recordAudit({
      actor: req.user,
      action: `Handoff ${decision}`,
      leadCode: lead.leadCode,
      detail: remark || decision,
      requestId: req.requestId,
    });

    res.json({ lead: serializeLead(lead) });
  }
);

// POST /api/v1/assignments/auto-route
assignmentsRouter.post(
  '/auto-route',
  requireRoles('Admin', 'Coordinator'),
  async (req, res) => {
    const pendingLeads = await LeadModel.find({
      archivedAt: null,
      closeStatus: null,
      forwardingStatus: { $ne: 'Rejected' },
      $or: [{ ownerName: '' }, { forwardingStatus: 'Pending' }],
    });

    let routed = 0;
    for (const lead of pendingLeads) {
      if (await autoRouteSingleLead(lead, true)) {
        routed++;
      }
    }

    res.json({ ok: true, routed });
  }
);

// POST /api/v1/assignments/simulate
assignmentsRouter.post(
  '/simulate',
  requireRoles('Admin', 'Coordinator'),
  async (req, res) => {
    const { businessUnit, product, enquiryGroup, region, priority } = req.body || {};
    const matched = await matchRoutingRule({
      businessUnit: businessUnit || 'ONEPWS',
      product: product || '',
      enquiryGroup: enquiryGroup || 'Domestic',
      region: region || 'Other / Unspecified',
      priority: priority || 'Normal',
    });

    res.json({
      matched: Boolean(matched),
      ownerName: matched?.ownerName || null,
      ruleId: matched ? String(matched.rule._id) : null,
      mode: matched?.rule.mode || null,
    });
  }
);

// Routing rules CRUD
assignmentsRouter.get('/rules', async (_req, res) => {
  const rules = await RoutingRuleModel.find().sort({ order: 1, createdAt: 1 }).lean();
  res.json({ rules: rules.map((r) => ({ ...r, id: String(r._id) })) });
});

assignmentsRouter.post('/rules', requireRoles('Admin'), async (req, res) => {
  const parsed = routingRuleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }
  const rule = await RoutingRuleModel.create(parsed.data);
  await recordAudit({
    actor: req.user,
    action: 'Routing rule created',
    entityType: 'RoutingRule',
    detail: `${rule.businessUnit || 'Any'} / ${rule.region || 'Any'} -> ${rule.ownerName}`,
    requestId: req.requestId,
  });
  res.status(201).json({ rule: { ...rule.toObject(), id: String(rule._id) } });
});

assignmentsRouter.patch('/rules/:id', requireRoles('Admin'), async (req, res) => {
  const parsed = routingRuleSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }
  const rule = await RoutingRuleModel.findByIdAndUpdate(req.params.id, parsed.data, { new: true });
  if (!rule) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Rule not found' } });
    return;
  }
  await recordAudit({
    actor: req.user,
    action: 'Routing rule updated',
    entityType: 'RoutingRule',
    detail: rule.ownerName,
    requestId: req.requestId,
  });
  res.json({ rule: { ...rule.toObject(), id: String(rule._id) } });
});

assignmentsRouter.delete('/rules/:id', requireRoles('Admin'), async (req, res) => {
  await RoutingRuleModel.findByIdAndDelete(req.params.id);
  await recordAudit({
    actor: req.user,
    action: 'Routing rule removed',
    entityType: 'RoutingRule',
    detail: String(req.params.id),
    requestId: req.requestId,
  });
  res.json({ ok: true });
});
