import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import { parse as parseCsv } from 'csv-parse/sync';
import {
  LEGACY_SF_HEADERS,
  LEGACY_SF_SNAPSHOT,
  inrToMinor,
  minorToINR,
  normalizeHeader,
  parseAmountINR,
  sanitizeCsvCell,
} from '@onepws/shared';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { LeadModel } from '../models/Lead.js';
import { OpportunityModel, SfReconciliationRowModel } from '../models/Entities.js';
import { recordAudit } from '../services/audit.js';

export const reconciliationRouter = Router();
reconciliationRouter.use(requireAuth);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const SAMPLE_SF_ROWS = [
  ['Demo account', 'Negotiation', '', '17925', '2172000', '2026-11-26', '', '', '', 'ONEPWS'],
  ['Demo account', 'Closure', 'Closed Won', '17940', '2880000', '2026-11-26', '2400000', '', '', 'ONEPWS'],
  ['Demo account', "Proposal Submitted to all SI's", '', '900097', '680000', '2026-11-26', '', '', '', 'PWS Floor'],
  ['Demo account', 'Closure', 'Closed Lost', 'DEMO-999', '250000', '2026-11-26', '', 'Budget Issue with Customer', '', 'WMSPL'],
];

async function evaluateSfRows(rows: any[]) {
  const leads = await LeadModel.find({ archivedAt: null, sapEnquiryNo: { $gt: '' } })
    .select('leadCode sapEnquiryNo')
    .lean();
  const bySap = new Map<string, string[]>();
  for (const l of leads) {
    const arr = bySap.get(l.sapEnquiryNo) || [];
    arr.push(l.leadCode);
    bySap.set(l.sapEnquiryNo, arr);
  }

  return rows.map((r) => {
    const matches = r.sapEnquiryNo ? bySap.get(r.sapEnquiryNo) || [] : [];
    const status = r.applied
      ? 'Applied'
      : matches.length === 1
        ? 'Ready'
        : matches.length > 1
          ? 'Multiple matches'
          : 'Unmatched';
    return {
      id: String(r._id),
      batchId: r.batchId,
      sapEnquiryNo: r.sapEnquiryNo,
      subStage: r.subStage,
      closeStatus: r.closeStatus,
      potentialValue: minorToINR(r.potentialValueMinor),
      stageChangeDate: r.stageChangeDate,
      finalOrderValue: minorToINR(r.finalOrderValueMinor),
      lossReason: r.lossReason,
      remarks: r.remarks,
      businessUnit: r.businessUnit,
      applied: r.applied,
      matchedLeadCodes: matches,
      status,
    };
  });
}

reconciliationRouter.get('/', async (_req, res) => {
  const rows = await SfReconciliationRowModel.find().sort({ createdAt: -1 }).limit(200).lean();
  const evaluated = await evaluateSfRows(rows);
  const opportunities = await OpportunityModel.find().sort({ updatedAt: -1 }).limit(100).lean();

  res.json({
    snapshot: LEGACY_SF_SNAPSHOT,
    rows: evaluated,
    opportunities: opportunities.map((o) => ({
      id: String(o._id),
      externalSystem: o.externalSystem,
      sapEnquiryNo: o.sapEnquiryNo,
      businessUnit: o.businessUnit,
      subStage: o.subStage,
      closeStatus: o.closeStatus,
      potentialValue: minorToINR(o.potentialValueMinor),
      finalOrderValue: minorToINR(o.finalOrderValueMinor),
      linkedLeadCodes: o.linkedLeadCodes,
      lastSyncedAt: o.lastSyncedAt,
    })),
  });
});

reconciliationRouter.get('/sample-csv', (_req, res) => {
  const csv =
    '\ufeff' +
    [LEGACY_SF_HEADERS, ...SAMPLE_SF_ROWS]
      .map((r) => r.map(sanitizeCsvCell).join(','))
      .join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="salesforce_sample.csv"');
  res.send(csv);
});

reconciliationRouter.post('/sample', requireRoles('Admin'), async (req, res) => {
  await SfReconciliationRowModel.deleteMany({});
  const batchId = `SF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  const docs = SAMPLE_SF_ROWS.map((r) => ({
    batchId,
    companyContact: r[0],
    subStage: r[1],
    closeStatus: r[2],
    sapEnquiryNo: r[3],
    potentialValueMinor: inrToMinor(parseAmountINR(r[4])),
    stageChangeDate: r[5],
    finalOrderValueMinor: inrToMinor(parseAmountINR(r[6])),
    lossReason: r[7],
    remarks: r[8],
    businessUnit: r[9],
    applied: false,
  }));

  await SfReconciliationRowModel.insertMany(docs);
  await recordAudit({
    actor: req.user,
    action: 'Sample Salesforce batch loaded',
    entityType: 'SfReconciliation',
    detail: `${batchId}: 4 sample rows`,
    requestId: req.requestId,
  });

  res.status(201).json({ ok: true, batchId, count: docs.length });
});

reconciliationRouter.post(
  '/import',
  requireRoles('Admin'),
  upload.single('file'),
  async (req, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: { code: 'NO_FILE', message: 'Upload a Salesforce CSV file' } });
      return;
    }

    const rows2D: string[][] = parseCsv(file.buffer.toString('utf8').replace(/^\uFEFF/, ''), {
      relax_column_count: true,
      skip_empty_lines: true,
    });
    if (rows2D.length < 2) {
      res.status(400).json({ error: { code: 'EMPTY_FILE', message: 'No data rows found' } });
      return;
    }

    const headers = rows2D[0].map(normalizeHeader);
    const idx = LEGACY_SF_HEADERS.map((h) => headers.indexOf(normalizeHeader(h)));
    if (idx[3] < 0 || idx[1] < 0) {
      res.status(400).json({
        error: {
          code: 'MISSING_COLUMNS',
          message: 'CSV must include SAP Enquiry Number and Sub Stage columns',
        },
      });
      return;
    }

    await SfReconciliationRowModel.deleteMany({});
    const batchId = `SF-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const docs = rows2D.slice(1).map((row) => ({
      batchId,
      companyContact: idx[0] >= 0 ? row[idx[0]] || '' : '',
      subStage: idx[1] >= 0 ? row[idx[1]] || '' : '',
      closeStatus: idx[2] >= 0 ? row[idx[2]] || '' : '',
      sapEnquiryNo: idx[3] >= 0 ? String(row[idx[3]] || '').trim() : '',
      potentialValueMinor: inrToMinor(parseAmountINR(idx[4] >= 0 ? row[idx[4]] : 0)),
      stageChangeDate: idx[5] >= 0 ? row[idx[5]] || '' : '',
      finalOrderValueMinor: inrToMinor(parseAmountINR(idx[6] >= 0 ? row[idx[6]] : 0)),
      lossReason: idx[7] >= 0 ? row[idx[7]] || '' : '',
      remarks: idx[8] >= 0 ? row[idx[8]] || '' : '',
      businessUnit: idx[9] >= 0 ? row[idx[9]] || '' : '',
      applied: false,
    }));

    await SfReconciliationRowModel.insertMany(docs);
    await recordAudit({
      actor: req.user,
      action: 'Salesforce CSV imported',
      entityType: 'SfReconciliation',
      detail: `${batchId}: ${docs.length} rows`,
      requestId: req.requestId,
    });

    res.status(201).json({ ok: true, batchId, count: docs.length });
  }
);

reconciliationRouter.post('/apply', requireRoles('Admin'), async (req, res) => {
  const rows = await SfReconciliationRowModel.find({ applied: false });
  const sapFreqInBatch = new Map<string, number>();
  for (const r of rows) {
    if (r.sapEnquiryNo) {
      sapFreqInBatch.set(r.sapEnquiryNo, (sapFreqInBatch.get(r.sapEnquiryNo) || 0) + 1);
    }
  }

  let applied = 0;
  let skipped = 0;

  for (const r of rows) {
    if (!r.sapEnquiryNo || sapFreqInBatch.get(r.sapEnquiryNo) !== 1 || !r.subStage) {
      skipped++;
      continue;
    }
    if (r.closeStatus === 'Closed Won' && !(r.finalOrderValueMinor > 0)) {
      skipped++;
      continue;
    }
    if (r.closeStatus === 'Closed Lost' && !r.lossReason) {
      skipped++;
      continue;
    }

    const matchingLeads = await LeadModel.find({
      archivedAt: null,
      sapEnquiryNo: r.sapEnquiryNo,
    });

    // Only unique matching SAP numbers are automatically applied
    if (matchingLeads.length !== 1) {
      skipped++;
      continue;
    }

    const lead = matchingLeads[0];
    lead.leadStage = r.subStage;
    lead.closeStatus = ['Closed Won', 'Closed Lost'].includes(r.closeStatus)
      ? (r.closeStatus as any)
      : null;
    lead.potentialValueMinor = r.potentialValueMinor;
    lead.stageChangeDate = r.stageChangeDate;
    lead.finalOrderValueMinor = r.finalOrderValueMinor;
    lead.lossReason = r.lossReason;
    lead.lostRemarks = r.remarks;
    lead.version += 1;
    lead.updatedBy = req.user!.name;
    await lead.save();

    // Upsert canonical Opportunity keyed uniquely by (externalSystem, sapEnquiryNo)
    await OpportunityModel.updateOne(
      { externalSystem: 'SAP', sapEnquiryNo: r.sapEnquiryNo },
      {
        $set: {
          companyName: lead.companyName,
          businessUnit: r.businessUnit || lead.businessUnit,
          subStage: r.subStage,
          closeStatus: r.closeStatus,
          potentialValueMinor: r.potentialValueMinor,
          finalOrderValueMinor: r.finalOrderValueMinor,
          stageChangeDate: r.stageChangeDate,
          lossReason: r.lossReason,
          remarks: r.remarks,
          lastSyncedAt: new Date(),
        },
        $addToSet: { linkedLeadCodes: lead.leadCode },
      },
      { upsert: true }
    );

    r.applied = true;
    r.appliedAt = new Date();
    r.status = 'Applied';
    r.matchedLeadCodes = [lead.leadCode];
    await r.save();

    await recordAudit({
      actor: req.user,
      action: 'Salesforce update applied',
      entityType: 'SfReconciliation',
      leadCode: lead.leadCode,
      detail: `SAP ${r.sapEnquiryNo} -> ${r.subStage}${r.closeStatus ? ` (${r.closeStatus})` : ''}`,
      requestId: req.requestId,
    });
    applied++;
  }

  res.json({ ok: true, applied, skipped });
});
