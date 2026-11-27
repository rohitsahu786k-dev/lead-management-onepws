import { Router } from 'express';
import { createTaskSchema } from '@onepws/shared';
import {
  buildLeadScopeFilter,
  canUserAccessLead,
  requireAuth,
  requireRoles,
} from '../middleware/auth.js';
import { LeadModel } from '../models/Lead.js';
import { TaskModel } from '../models/Entities.js';
import { recordAudit } from '../services/audit.js';

export const tasksRouter = Router();
tasksRouter.use(requireAuth);

tasksRouter.get('/', async (req, res) => {
  const scope = buildLeadScopeFilter(req.user!);
  const visibleLeads = await LeadModel.find(scope).select('leadCode').lean();
  const visibleCodes = visibleLeads.map((l) => l.leadCode);

  const tasks = await TaskModel.find({ leadCode: { $in: visibleCodes } })
    .sort({ done: 1, dueDate: 1 })
    .lean();

  res.json({
    tasks: tasks.map((t) => ({ ...t, id: String(t._id) })),
  });
});

tasksRouter.post(
  '/',
  requireRoles('Admin', 'Marketing', 'Coordinator', 'Sales'),
  async (req, res) => {
    const parsed = createTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
      return;
    }
    const d = parsed.data;
    const q = d.leadId.startsWith('L-') ? { leadCode: d.leadId } : { _id: d.leadId };
    const lead = await LeadModel.findOne({ ...q, archivedAt: null });
    if (!lead) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Lead not found' } });
      return;
    }
    if (!canUserAccessLead(req.user!, lead)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
      return;
    }

    const task = await TaskModel.create({
      leadCode: lead.leadCode,
      leadId: lead._id,
      title: d.title,
      dueDate: d.dueDate,
      ownerName: d.ownerName,
      priority: d.priority,
      kind: d.kind,
      done: false,
      notified: false,
      createdBy: req.user!.name,
    });

    lead.nextFollowUpDate = d.dueDate;
    lead.lastMeaningfulActivityAt = new Date();
    await lead.save();

    await recordAudit({
      actor: req.user,
      action: 'Follow-up created',
      entityType: 'Task',
      leadCode: lead.leadCode,
      detail: `${d.title} · due ${d.dueDate}`,
      requestId: req.requestId,
    });

    res.status(201).json({ task: { ...task.toObject(), id: String(task._id) } });
  }
);

tasksRouter.patch(
  '/:id/complete',
  requireRoles('Admin', 'Marketing', 'Coordinator', 'Sales'),
  async (req, res) => {
    const task = await TaskModel.findById(req.params.id);
    if (!task) {
      res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Task not found' } });
      return;
    }
    const lead = await LeadModel.findOne({ leadCode: task.leadCode }).lean();
    if (lead && !canUserAccessLead(req.user!, lead)) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Access denied' } });
      return;
    }

    task.done = true;
    task.completedAt = new Date();
    await task.save();

    await recordAudit({
      actor: req.user,
      action: 'Follow-up completed',
      entityType: 'Task',
      leadCode: task.leadCode,
      detail: task.title,
      requestId: req.requestId,
    });

    res.json({ task: { ...task.toObject(), id: String(task._id) } });
  }
);
