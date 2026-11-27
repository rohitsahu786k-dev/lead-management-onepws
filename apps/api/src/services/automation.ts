import {
  BUSINESS_UNITS,
  deriveLeadStatus,
  formatINR,
  isLeadOpen,
  minorToINR,
} from '@onepws/shared';
import { LeadModel, type ILead } from '../models/Lead.js';
import { UserModel } from '../models/User.js';
import {
  AutomationRunModel,
  CommunicationModel,
  NotificationModel,
  RoutingRuleModel,
  SystemConfigModel,
  TaskModel,
  type IRoutingRule,
} from '../models/Entities.js';
import { queueEmail } from './email.js';
import { recordAudit } from './audit.js';

export async function getSystemConfig() {
  let cfg = await SystemConfigModel.findOne({ key: 'default' });
  if (!cfg) {
    cfg = await SystemConfigModel.create({ key: 'default' });
  }
  return cfg;
}

export async function getNextLeadCode(): Promise<string> {
  const cfg = await SystemConfigModel.findOneAndUpdate(
    { key: 'default' },
    { $inc: { nextLeadSeq: 1 } },
    { new: false, upsert: true }
  );
  const seq = cfg?.nextLeadSeq ?? 525;
  return `L-${String(seq).padStart(4, '0')}`;
}

export async function resolveRecipientEmail(name: string): Promise<string> {
  const u = await UserModel.findOne({ name }).lean();
  return u?.email || `${name} (configure email)`;
}

export async function matchRoutingRule(lead: {
  businessUnit: string;
  product?: string;
  enquiryGroup: string;
  region: string;
  priority?: string;
}): Promise<{ rule: IRoutingRule; ownerName: string } | null> {
  const rules = await RoutingRuleModel.find({ active: true }).sort({ order: 1, createdAt: 1 });
  const activeSalesUsers = await UserModel.find({
    role: 'Sales',
    active: true,
    onLeave: { $ne: true },
  }).lean();
  const activeSet = new Set(activeSalesUsers.map((u) => u.name));

  for (const r of rules) {
    if (r.businessUnit && r.businessUnit !== lead.businessUnit) continue;
    if (r.product && lead.product && r.product !== lead.product) continue;
    if (r.enquiryGroup && r.enquiryGroup !== lead.enquiryGroup) continue;
    if (r.region && r.region !== lead.region) continue;
    if (r.priority && lead.priority && r.priority !== lead.priority) continue;

    if (r.mode === 'round_robin' && r.eligibleOwners.length > 0) {
      const eligible = r.eligibleOwners.filter((n) => activeSet.has(n));
      if (eligible.length === 0) continue;
      const nextIdx = (r.lastAssignedIndex + 1) % eligible.length;
      return { rule: r, ownerName: eligible[nextIdx] };
    }

    if (activeSet.has(r.ownerName)) {
      return { rule: r, ownerName: r.ownerName };
    }
  }
  return null;
}

export async function createFirstResponseTaskIfNeeded(lead: ILead): Promise<void> {
  const cfg = await getSystemConfig();
  if (!cfg.firstTask || !lead.ownerName || !isLeadOpen(lead) || lead.firstContactAt) return;

  const existing = await TaskModel.findOne({
    leadCode: lead.leadCode,
    kind: 'first-contact',
    done: false,
  });
  if (existing) return;

  const due = new Date(Date.now() + cfg.firstResponseSlaHours * 3600000).toISOString().slice(0, 10);
  await TaskModel.create({
    leadCode: lead.leadCode,
    leadId: lead._id,
    title: `First customer response: ${lead.companyName}`,
    dueDate: due,
    ownerName: lead.ownerName,
    ownerId: lead.ownerId ?? null,
    priority: lead.priority || 'Normal',
    kind: 'first-contact',
    done: false,
    notified: false,
  });

  if (!lead.nextFollowUpDate) {
    lead.nextFollowUpDate = due;
    await lead.save();
  }

  await recordAudit({
    action: 'First response task created',
    leadCode: lead.leadCode,
    detail: `Due ${due} -> ${lead.ownerName}`,
    source: 'automation',
  });
}

export async function handleLeadAssigned(lead: ILead, previousOwner = ''): Promise<void> {
  const cfg = await getSystemConfig();
  lead.assignedAt = new Date();
  lead.assignmentEscalationTier = 0;
  lead.firstResponseEscalated = false;
  lead.handoffStatus = 'pending';
  await lead.save();

  // Transfer open tasks to new owner
  await TaskModel.updateMany(
    { leadCode: lead.leadCode, done: false },
    { $set: { ownerName: lead.ownerName, ownerId: lead.ownerId ?? null } }
  );

  await createFirstResponseTaskIfNeeded(lead);

  if (cfg.assign && lead.ownerName) {
    const to = await resolveRecipientEmail(lead.ownerName);
    await queueEmail({
      type: 'Lead assigned',
      leadCode: lead.leadCode,
      to,
      subject: `Lead assigned | ${lead.leadCode} | ${lead.subject}`,
      body: `Hello ${lead.ownerName},\nA new ${lead.product} enquiry has been assigned to you.\nLead: ${lead.leadCode}\nAccount: ${lead.companyName}\nRegion: ${lead.region}\nPlease respond within ${cfg.firstResponseSlaHours} hours.`,
    });

    if (previousOwner && previousOwner !== lead.ownerName) {
      const oldTo = await resolveRecipientEmail(previousOwner);
      await queueEmail({
        type: 'Lead reassigned',
        leadCode: lead.leadCode,
        to: oldTo,
        subject: `Lead reassigned | ${lead.leadCode} | ${lead.subject}`,
        body: `Lead ${lead.leadCode} (${lead.companyName}) has been reassigned from ${previousOwner} to ${lead.ownerName}. Open tasks have been transferred.`,
      });
    }
  }

  if (lead.ownerId) {
    await NotificationModel.create({
      userId: lead.ownerId,
      title: `Assigned: ${lead.leadCode}`,
      message: `${lead.companyName} (${lead.product}) assigned to you.`,
      leadCode: lead.leadCode,
    });
  }
}

export async function closeLeadOpenTasks(lead: ILead): Promise<void> {
  await TaskModel.updateMany(
    { leadCode: lead.leadCode, done: false },
    { $set: { done: true, closedWithLead: true, completedAt: new Date() } }
  );
  if (lead.nextFollowUpDate) {
    lead.nextFollowUpDate = '';
    await lead.save();
  }
}

export async function autoRouteSingleLead(lead: ILead, forceEvenIfDisabled = false): Promise<boolean> {
  const cfg = await getSystemConfig();
  if (!forceEvenIfDisabled && !cfg.autoAssign) return false;
  if (deriveLeadStatus(lead) !== 'Unassigned') return false;

  const matched = await matchRoutingRule(lead);
  if (!matched) return false;

  const ownerDoc = await UserModel.findOne({ name: matched.ownerName, active: true }).lean();
  if (!ownerDoc) return false;

  if (matched.rule.mode === 'round_robin') {
    const eligible = matched.rule.eligibleOwners;
    matched.rule.lastAssignedIndex = eligible.indexOf(matched.ownerName);
    await matched.rule.save();
  }

  lead.ownerName = ownerDoc.name;
  lead.ownerId = ownerDoc._id;
  lead.forwardingStatus = 'Done';
  lead.version += 1;
  await lead.save();

  await recordAudit({
    action: 'Auto-routed',
    leadCode: lead.leadCode,
    detail: `Matched rule -> ${ownerDoc.name}`,
    source: 'automation',
  });

  await handleLeadAssigned(lead);
  return true;
}

export async function generateManagementDigestText(): Promise<string> {
  const todayStr = new Date().toISOString().slice(0, 10);
  const allLeads = await LeadModel.find({ archivedAt: null }).lean();
  const openLeads = allLeads.filter((l) => isLeadOpen(l));
  const recent = allLeads.filter((l) => l.receivedDate === todayStr);
  const unassigned = openLeads.filter((l) => deriveLeadStatus(l) === 'Unassigned').length;
  const overdueTasks = await TaskModel.countDocuments({ done: false, dueDate: { $lt: todayStr } });
  const won = allLeads.filter((l) => l.closeStatus === 'Closed Won').length;
  const lost = allLeads.filter((l) => l.closeStatus === 'Closed Lost').length;
  const finalSum = allLeads.reduce((acc, l) => acc + minorToINR(l.finalOrderValueMinor), 0);

  const buLines = BUSINESS_UNITS.map(
    (bu) => `${bu}: ${recent.filter((l) => l.businessUnit === bu).length}`
  ).join('\n');

  return [
    `ONEPWS daily lead digest | ${todayStr}`,
    `New enquiries today: ${recent.length}`,
    `Unassigned: ${unassigned}`,
    `Overdue tasks: ${overdueTasks}`,
    `Open enquiries: ${openLeads.length}`,
    `Closed won: ${won}`,
    `Closed lost: ${lost}`,
    `Final order value (register): ${formatINR(finalSum)}`,
    '',
    'Business units today:',
    buLines,
    '',
    'Note: Salesforce SF_Dump historical snapshot is tracked separately.',
  ].join('\n');
}

export async function runAutomationCycle(trigger: 'manual' | 'scheduled' | 'worker' = 'manual') {
  const cfg = await getSystemConfig();
  const nowMs = Date.now();
  const todayStr = new Date().toISOString().slice(0, 10);

  let routed = 0;
  let alerts = 0;
  let delivered = 0;

  const openLeads = await LeadModel.find({
    archivedAt: null,
    closeStatus: null,
    forwardingStatus: { $ne: 'Rejected' },
  });

  for (const lead of openLeads) {
    // 1. Auto-route unassigned
    if (await autoRouteSingleLead(lead, false)) {
      routed++;
      continue;
    }

    // 2. Unassigned SLA escalation (once per tier per assignment cycle)
    if (
      cfg.escalate &&
      deriveLeadStatus(lead) === 'Unassigned' &&
      !lead.isDemoSeed &&
      lead.assignmentEscalationTier === 0 &&
      nowMs - lead.createdAt.getTime() >= cfg.slaHours * 3600000
    ) {
      await queueEmail({
        dedupKey: `assign-sla:${lead.leadCode}:tier1`,
        type: 'Assignment SLA escalation',
        leadCode: lead.leadCode,
        to: cfg.managerEmail,
        subject: `Assignment SLA escalation | ${lead.leadCode} | ${lead.subject}`,
        body: `Enquiry ${lead.leadCode} (${lead.companyName}) has been unassigned beyond ${cfg.slaHours}h SLA.`,
      });
      lead.assignmentEscalationTier = 1;
      await lead.save();
      alerts++;
    }

    // 3. First-response SLA breach (only tracked for explicitly assigned records)
    if (
      lead.assignedAt &&
      !lead.firstContactAt &&
      !lead.firstResponseEscalated &&
      nowMs - lead.assignedAt.getTime() >= cfg.firstResponseSlaHours * 3600000
    ) {
      await queueEmail({
        dedupKey: `first-response-sla:${lead.leadCode}:${lead.assignedAt.toISOString()}`,
        type: 'First response SLA breached',
        leadCode: lead.leadCode,
        to: cfg.managerEmail,
        subject: `First response SLA breached | ${lead.leadCode} | ${lead.subject}`,
        body: `Lead ${lead.leadCode} assigned to ${lead.ownerName} has no recorded first customer contact within ${cfg.firstResponseSlaHours}h.`,
      });
      lead.firstResponseEscalated = true;
      await lead.save();
      alerts++;
    }

    // 4. Stale opportunity nudge (never auto-closes)
    if (cfg.stale && !lead.isDemoSeed && lead.ownerName) {
      const lastActivity =
        lead.lastMeaningfulActivityAt || lead.firstContactAt || lead.assignedAt || lead.createdAt;
      const staleKey = lastActivity.toISOString().slice(0, 10);
      if (
        lead.staleNotifiedKey !== staleKey &&
        nowMs - lastActivity.getTime() >= cfg.staleDays * 86400000
      ) {
        await queueEmail({
          dedupKey: `stale:${lead.leadCode}:${staleKey}`,
          type: 'Stale enquiry review',
          leadCode: lead.leadCode,
          to: cfg.managerEmail,
          subject: `Stale enquiry review | ${lead.leadCode} | ${lead.subject}`,
          body: `Lead ${lead.leadCode} (${lead.companyName}, owner: ${lead.ownerName}) has had no meaningful activity for ${cfg.staleDays}+ days.`,
        });
        lead.staleNotifiedKey = staleKey;
        await lead.save();
        alerts++;
      }
    }
  }

  // 5. Due/overdue task reminders
  if (cfg.reminder) {
    const dueTasks = await TaskModel.find({
      done: false,
      notified: false,
      dueDate: { $lte: todayStr },
    });
    for (const task of dueTasks) {
      const lead = await LeadModel.findOne({ leadCode: task.leadCode }).lean();
      if (lead && isLeadOpen(lead)) {
        const to = await resolveRecipientEmail(task.ownerName);
        await queueEmail({
          dedupKey: `task-reminder:${String(task._id)}`,
          type: 'Follow-up reminder',
          leadCode: task.leadCode,
          to,
          subject: `Follow-up reminder | ${task.leadCode} | ${task.title}`,
          body: `Task: ${task.title}\nDue: ${task.dueDate}\nLead: ${task.leadCode}`,
        });
        task.notified = true;
        await task.save();
        alerts++;
      }
    }
  }

  // 6. Daily management digest (idempotent per day)
  if (cfg.digest && !cfg.digestHistory.includes(todayStr)) {
    const digestText = await generateManagementDigestText();
    await queueEmail({
      dedupKey: `daily-digest:${todayStr}:${cfg.managerEmail.toLowerCase()}`,
      type: 'Daily management digest',
      leadCode: '',
      to: cfg.managerEmail,
      subject: `Daily management digest | ${todayStr}`,
      body: digestText,
    });
    cfg.digestHistory.push(todayStr);
    await cfg.save();
    alerts++;
  }

  // 7. Auto-deliver simulation if enabled in sandbox
  if (cfg.autoDeliver) {
    const pending = await CommunicationModel.find({ status: 'queued' }).limit(50);
    for (const comm of pending) {
      comm.status = 'sandbox_captured';
      comm.executedAt = new Date();
      await comm.save();
      delivered++;
    }
  }

  const run = await AutomationRunModel.create({
    trigger,
    routed,
    alerts,
    delivered,
    notes: `${routed} routed, ${alerts} alerts, ${delivered} processed`,
  });

  return run;
}
