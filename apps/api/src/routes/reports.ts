import { Router } from 'express';
import ExcelJS from 'exceljs';
import {
  LEGACY_ORIGINAL_FIELDS,
  LEGACY_SF_SNAPSHOT,
  PRODUCT_BUCKETS,
  deriveLeadStatus,
  formatMonthYear,
  isLeadOpen,
  minorToINR,
  reportScheduleSchema,
  sanitizeCsvCell,
  sanitizeSpreadsheetValue,
  savedViewSchema,
} from '@onepws/shared';
import { buildLeadScopeFilter, requireAuth, requireRoles } from '../middleware/auth.js';
import { LeadModel, type ILead } from '../models/Lead.js';
import { ReportScheduleModel, SavedViewModel, SfReconciliationRowModel } from '../models/Entities.js';
import {
  buildLeadQueryFilter,
  buildSeries,
  computeGroupCounts,
  computeOwnerReport,
  computeSlaMetrics,
  computeSourceProductMatrix,
  computeUniqueSapPotentialAndFinal,
  filterByDerivedStatus,
} from '../services/reporting.js';
import { getSystemConfig } from '../services/automation.js';
import { serializeLead } from './leads.js';

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

async function getScopedFilteredLeads(req: any): Promise<ILead[]> {
  const scope = buildLeadScopeFilter(req.user!);
  const filter = buildLeadQueryFilter(scope, req.query as Record<string, unknown>);
  let leads = (await LeadModel.find(filter).sort({ receivedDate: -1 }).lean()) as unknown as ILead[];
  if (typeof req.query.status === 'string' && req.query.status) {
    leads = filterByDerivedStatus(leads, req.query.status);
  }
  return leads;
}

// GET /api/v1/reports/overview
reportsRouter.get('/overview', async (req, res) => {
  const [leads, cfg] = await Promise.all([getScopedFilteredLeads(req), getSystemConfig()]);
  const period = req.query.period === 'week' ? 'week' : 'month';

  const total = leads.length;
  const forwarded = leads.filter((l) => l.forwardingStatus === 'Done').length;
  const rejected = leads.filter((l) => l.forwardingStatus === 'Rejected').length;
  const unassigned = leads.filter((l) => deriveLeadStatus(l) === 'Unassigned').length;
  const stageUpdated = leads.filter(
    (l) => l.leadStage && l.leadStage !== 'New' && l.leadStage !== 'Sales person is already working on this enquiry.'
  ).length;
  const closedWon = leads.filter((l) => l.closeStatus === 'Closed Won').length;
  const closedLost = leads.filter((l) => l.closeStatus === 'Closed Lost').length;
  const availableMonths = Array.from(
    new Set(leads.map((l) => String(l.receivedDate || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))
  ).sort();
  const latestMonth = availableMonths[availableMonths.length - 1] || new Date().toISOString().slice(0, 7);
  const latestMonthCount = leads.filter((l) => l.receivedDate.startsWith(latestMonth)).length;

  const financials = computeUniqueSapPotentialAndFinal(leads);
  const trendSeries = buildSeries(leads, period);
  const sla = computeSlaMetrics(leads, cfg.firstResponseSlaHours);

  res.json({
    kpis: {
      total,
      novemberCount: latestMonthCount,
      latestMonth,
      latestMonthLabel: formatMonthYear(latestMonth),
      latestMonthCount,
      forwarded,
      forwardingRate: total ? Math.round((forwarded / total) * 100) : 0,
      rejected,
      unassigned,
      stageUpdated,
      closedWon,
      closedLost,
      rawPotentialInr: financials.rawPotentialInr,
      dedupedPotentialInr: financials.dedupedPotentialInr,
      wonFinalOrderInr: financials.wonFinalOrderInr,
      weightedForecastInr: financials.weightedForecastInr,
      sharedSapIds: financials.sharedSapIds,
    },
    availableMonths,
    trendSeries: period === 'week' ? trendSeries.slice(-12) : trendSeries,
    businessUnitMix: sla.businessUnitMix,
    topSources: computeGroupCounts(leads, (l) => l.source).slice(0, 8),
    marketCoverage: {
      domestic: leads.filter((l) => l.enquiryGroup === 'Domestic').length,
      export: leads.filter((l) => l.enquiryGroup === 'Export').length,
    },
    topOwners: computeGroupCounts(leads, (l) => l.ownerName || 'Unassigned').slice(0, 7),
    recentLeads: leads.slice(0, 6).map(serializeLead),
    sla,
  });
});

// GET /api/v1/reports/analytics
reportsRouter.get('/analytics', async (req, res) => {
  const leads = await getScopedFilteredLeads(req);
  const cfg = await getSystemConfig();
  const availableMonths = Array.from(
    new Set(leads.map((l) => String(l.receivedDate || '').slice(0, 7)).filter((m) => /^\d{4}-\d{2}$/.test(m)))
  ).sort();
  const defaultMonth = availableMonths[availableMonths.length - 1] || new Date().toISOString().slice(0, 7);
  const reportMonth =
    typeof req.query.reportMonth === 'string' && req.query.reportMonth
      ? req.query.reportMonth
      : defaultMonth;
  const weeklySeries = buildSeries(leads, 'week');
  const weeks = weeklySeries.map((w) => String(w.key));
  const reportWeek =
    typeof req.query.reportWeek === 'string' && weeks.includes(req.query.reportWeek)
      ? req.query.reportWeek
      : weeks[weeks.length - 1] || '';

  const monthLeads = leads.filter((l) => l.receivedDate.startsWith(reportMonth));
  const weekLeads = leads.filter((l) => {
    const ws = buildSeries([l], 'week')[0]?.key;
    return ws === reportWeek;
  });

  const financials = computeUniqueSapPotentialAndFinal(leads);
  const sla = computeSlaMetrics(leads, cfg.firstResponseSlaHours);

  // Live Salesforce reconciliation stats from DB (never hardcoded)
  const sfRows = await SfReconciliationRowModel.find().lean();
  const liveSfSnapshot =
    sfRows.length > 0
      ? {
          totalRecords: sfRows.length,
          closedWon: sfRows.filter((r) => r.closeStatus === 'Closed Won').length,
          closedLost: sfRows.filter((r) => r.closeStatus === 'Closed Lost').length,
          open: sfRows.filter((r) => !r.closeStatus).length,
          disclaimer: `Live Salesforce/SAP reconciliation table contains ${sfRows.length} rows (${sfRows.filter((r) => r.closeStatus === 'Closed Won').length} Closed Won, ${sfRows.filter((r) => r.closeStatus === 'Closed Lost').length} Closed Lost, ${sfRows.filter((r) => !r.closeStatus).length} Open). Kept separate from marketing enquiry conversions.`,
        }
      : {
          ...LEGACY_SF_SNAPSHOT,
          disclaimer: 'No Salesforce/SAP rows imported yet. Upload an SF dump in Salesforce / SAP to reconcile.',
        };

  res.json({
    kpis: {
      filteredEnquiries: leads.length,
      stageUpdated: leads.filter((l) => l.leadStage && l.leadStage !== 'New').length,
      wonOrderValueInr: financials.wonFinalOrderInr,
      dedupedPotentialInr: financials.dedupedPotentialInr,
      weightedForecastInr: financials.weightedForecastInr,
      closedLost: leads.filter((l) => l.closeStatus === 'Closed Lost').length,
      cplStatus: 'Unavailable (no verified campaign spend configured)',
    },
    availableMonths,
    monthlySeries: buildSeries(leads, 'month'),
    weeklySeries,
    productBreakdown: computeGroupCounts(leads, (l) => l.product),
    sourceBreakdown: computeGroupCounts(leads, (l) => l.source),
    lossReasonBreakdown: computeGroupCounts(
      leads.filter((l) => l.lossReason),
      (l) => l.lossReason
    ),
    businessUnitMix: sla.businessUnitMix,
    monthlyMatrix: {
      month: reportMonth,
      rows: computeSourceProductMatrix(monthLeads, cfg.sources),
    },
    weeklyMatrix: {
      week: reportWeek,
      availableWeeks: weeks,
      rows: computeSourceProductMatrix(weekLeads, cfg.sources),
    },
    ownerPerformance: computeOwnerReport(leads),
    conversionSummary: {
      forwarded: leads.filter((l) => l.forwardingStatus === 'Done').length,
      rejected: leads.filter((l) => l.forwardingStatus === 'Rejected').length,
      closedWon: leads.filter((l) => l.closeStatus === 'Closed Won').length,
      closedLost: leads.filter((l) => l.closeStatus === 'Closed Lost').length,
    },
    sla,
    sfSnapshot: liveSfSnapshot,
  });
});

// GET /api/v1/reports/data-quality
reportsRouter.get('/data-quality', async (req, res) => {
  const scope = buildLeadScopeFilter(req.user!);
  const leads = (await LeadModel.find(scope).sort({ receivedDate: -1 }).lean()) as unknown as ILead[];

  const missingContact = leads.filter((l) => !l.email && !l.phone);
  const missingTerritory = leads.filter((l) => !l.region || l.region === 'Other / Unspecified');
  const openNoStage = leads.filter((l) => isLeadOpen(l) && l.ownerName && !l.leadStage);

  const sapGroups = new Map<string, ILead[]>();
  for (const l of leads) {
    if (l.sapEnquiryNo) {
      const arr = sapGroups.get(l.sapEnquiryNo) || [];
      arr.push(l);
      sapGroups.set(l.sapEnquiryNo, arr);
    }
  }
  const sharedSap = [...sapGroups.entries()]
    .filter(([, arr]) => arr.length > 1)
    .map(([sapEnquiryNo, arr]) => ({
      sapEnquiryNo,
      leadCodes: arr.map((x) => x.leadCode),
      count: arr.length,
    }));

  res.json({
    kpis: {
      missingContact: missingContact.length,
      missingTerritory: missingTerritory.length,
      sharedSapCount: sharedSap.length,
      openNoStage: openNoStage.length,
    },
    sharedSap,
    territoryReview: missingTerritory.slice(0, 25).map(serializeLead),
    openWithoutStage: openNoStage.slice(0, 30).map(serializeLead),
  });
});

// GET /api/v1/reports/accounts
reportsRouter.get('/accounts', async (req, res) => {
  const scope = buildLeadScopeFilter(req.user!);
  const q = String(req.query.q || '').trim().toLowerCase();
  const leads = (await LeadModel.find(scope).sort({ receivedDate: -1 }).lean()) as unknown as ILead[];

  const grouped = new Map<string, ILead[]>();
  for (const l of leads) {
    const key = l.normalizedCompanyName || String(l.companyName || 'unknown').trim().toLowerCase();
    const arr = grouped.get(key) || [];
    arr.push(l);
    grouped.set(key, arr);
  }

  let accounts = [...grouped.values()].map((list) => ({
    companyName: list[0].companyName,
    enquiryCount: list.length,
    products: [...new Set(list.map((l) => l.product))],
    owners: [...new Set(list.map((l) => l.ownerName || 'Unassigned'))],
    hasOpen: list.some(isLeadOpen),
    leads: list.map(serializeLead),
  }));

  if (q) {
    accounts = accounts.filter(
      (a) =>
        a.companyName.toLowerCase().includes(q) ||
        a.leads.some((l) =>
          [l.contactName, l.email, l.phone].some((x) => String(x || '').toLowerCase().includes(q))
        )
    );
  }

  accounts.sort((a, b) => b.enquiryCount - a.enquiryCount);

  res.json({
    kpis: {
      totalAccounts: grouped.size,
      repeatAccounts: [...grouped.values()].filter((v) => v.length > 1).length,
      activeAccounts: [...grouped.values()].filter((v) => v.some(isLeadOpen)).length,
      visibleLeads: leads.length,
    },
    accounts: accounts.slice(0, 100),
    totalMatching: accounts.length,
  });
});

// GET /api/v1/reports/export (formula-injection-safe CSV or XLSX, strictly role-scoped)
reportsRouter.get('/export', async (req, res) => {
  const format = req.query.format === 'xlsx' ? 'xlsx' : 'csv';
  const kind = String(req.query.kind || 'leads'); // leads | month | week
  const leads = await getScopedFilteredLeads(req);

  if (kind === 'month' || kind === 'week') {
    const series = buildSeries(leads, kind);
    const headers = [kind === 'month' ? 'Month' : 'Week start', ...PRODUCT_BUCKETS, 'Total'];
    const rows = series.map((d) => [
      d.key,
      ...PRODUCT_BUCKETS.map((b) => d[b] ?? 0),
      d.total,
    ]);

    if (format === 'xlsx') {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet(`${kind}-report`);
      ws.addRow(headers);
      rows.forEach((r) => ws.addRow(r.map(sanitizeSpreadsheetValue)));
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="onepws_${kind}_report.xlsx"`);
      await wb.xlsx.write(res);
      res.end();
      return;
    }

    const csv =
      '\ufeff' +
      [headers, ...rows].map((r) => r.map(sanitizeCsvCell).join(',')).join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="onepws_${kind}_report.csv"`);
    res.send(csv);
    return;
  }

  const headers = LEGACY_ORIGINAL_FIELDS.map(([label]) => label);
  const rows = leads.map((l) => {
    const s = serializeLead(l);
    return LEGACY_ORIGINAL_FIELDS.map(([, key]) => {
      if (key === 'monthYear') return formatMonthYear(s.receivedDate.slice(0, 7));
      return (s as Record<string, unknown>)[key] ?? '';
    });
  });

  if (format === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'ONEPWS Lead Intelligence';
    wb.created = new Date();

    const styleHeaderRow = (row: ExcelJS.Row) => {
      row.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
      row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF18181B' } };
      row.alignment = { vertical: 'middle', horizontal: 'left' };
      row.height = 24;
    };

    // Sheet 1: Executive Summary
    const summaryWs = wb.addWorksheet('Executive Summary');
    const financials = computeUniqueSapPotentialAndFinal(leads);
    const forwarded = leads.filter((l) => l.forwardingStatus === 'Done').length;
    const rejected = leads.filter((l) => l.forwardingStatus === 'Rejected').length;
    const won = leads.filter((l) => l.closeStatus === 'Closed Won').length;
    const lost = leads.filter((l) => l.closeStatus === 'Closed Lost').length;

    summaryWs.addRow(['ONEPWS Lead Intelligence — Dynamic Executive Report']).font = { bold: true, size: 14 };
    summaryWs.addRow([`Generated: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`, `Exported by: ${req.user!.name} (${req.user!.role})`]);
    summaryWs.addRow([]);
    styleHeaderRow(summaryWs.addRow(['Metric', 'Value']));
    summaryWs.addRow(['Total Enquiries', leads.length]);
    summaryWs.addRow(['Forwarded to Sales', forwarded]);
    summaryWs.addRow(['Rejected', rejected]);
    summaryWs.addRow(['Closed Won', won]);
    summaryWs.addRow(['Closed Lost', lost]);
    summaryWs.addRow(['Deduped Potential (INR)', financials.dedupedPotentialInr]);
    summaryWs.addRow(['Won Final Order Value (INR)', financials.wonFinalOrderInr]);
    summaryWs.addRow([]);
    styleHeaderRow(summaryWs.addRow(['Enquiry Source', 'Lead Count']));
    computeGroupCounts(leads, (l) => l.source).forEach((s) => summaryWs.addRow([s.name, s.count]));
    summaryWs.addRow([]);
    styleHeaderRow(summaryWs.addRow(['Business Unit', 'Lead Count']));
    computeGroupCounts(leads, (l) => l.businessUnit).forEach((b) => summaryWs.addRow([b.name, b.count]));
    summaryWs.columns = [{ width: 36 }, { width: 24 }];

    // Sheet 2: Full Leads Register
    const ws = wb.addWorksheet('Leads Register');
    styleHeaderRow(ws.addRow(headers));
    rows.forEach((r) => ws.addRow(r.map(sanitizeSpreadsheetValue)));
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, rows.length + 1), column: headers.length },
    };
    ws.columns.forEach((col) => {
      col.width = 20;
    });

    // Sheet 3: Monthly Trend
    const monthWs = wb.addWorksheet('Monthly Trend');
    const monthly = buildSeries(leads, 'month');
    styleHeaderRow(monthWs.addRow(['Month', ...PRODUCT_BUCKETS, 'Total']));
    monthly.forEach((m) =>
      monthWs.addRow([m.fullLabel || m.key, ...PRODUCT_BUCKETS.map((b) => m[b] ?? 0), m.total])
    );
    monthWs.views = [{ state: 'frozen', ySplit: 1 }];
    monthWs.columns.forEach((col) => {
      col.width = 16;
    });

    // Sheet 4: Sales Owner Performance
    const ownerWs = wb.addWorksheet('Owner Performance');
    styleHeaderRow(
      ownerWs.addRow([
        'Sales Owner',
        'Assigned',
        'Forwarded',
        'Stage Updated',
        'Won',
        'Lost',
        'Deduped Potential (INR)',
        'Final Order Value (INR)',
      ])
    );
    computeOwnerReport(leads).forEach((o) =>
      ownerWs.addRow([
        o.ownerName,
        o.assigned,
        o.forwarded,
        o.stageUpdated,
        o.won,
        o.lost,
        o.dedupedPotentialInr,
        o.finalOrderInr,
      ])
    );
    ownerWs.views = [{ state: 'frozen', ySplit: 1 }];
    ownerWs.columns.forEach((col) => {
      col.width = 20;
    });

    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Disposition', `attachment; filename="onepws_report_${stamp}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
    return;
  }

  const csv =
    '\ufeff' +
    [headers, ...rows].map((r) => r.map(sanitizeCsvCell).join(',')).join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="onepws_leads.csv"');
  res.send(csv);
});

// Saved Views CRUD
reportsRouter.get('/saved-views', async (req, res) => {
  const views = await SavedViewModel.find({
    $or: [{ ownerId: req.user!.id }, { isShared: true }],
  })
    .sort({ createdAt: -1 })
    .lean();
  res.json({ views: views.map((v) => ({ ...v, id: String(v._id) })) });
});

reportsRouter.post('/saved-views', async (req, res) => {
  const parsed = savedViewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }
  const view = await SavedViewModel.create({
    ...parsed.data,
    ownerId: req.user!.id,
    ownerName: req.user!.name,
  });
  res.status(201).json({ view: { ...view.toObject(), id: String(view._id) } });
});

reportsRouter.delete('/saved-views/:id', async (req, res) => {
  await SavedViewModel.deleteOne({ _id: req.params.id, ownerId: req.user!.id });
  res.json({ ok: true });
});

// Report Schedules CRUD
reportsRouter.get('/schedules', requireRoles('Admin', 'Management'), async (_req, res) => {
  const schedules = await ReportScheduleModel.find().sort({ createdAt: -1 }).lean();
  res.json({ schedules: schedules.map((s) => ({ ...s, id: String(s._id) })) });
});

reportsRouter.post('/schedules', requireRoles('Admin'), async (req, res) => {
  const parsed = reportScheduleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }
  const schedule = await ReportScheduleModel.create({
    ...parsed.data,
    createdBy: req.user!.name,
  });
  res.status(201).json({ schedule: { ...schedule.toObject(), id: String(schedule._id) } });
});

reportsRouter.patch('/schedules/:id', requireRoles('Admin'), async (req, res) => {
  const parsed = reportScheduleSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: { code: 'VALIDATION_ERROR', details: parsed.error.flatten() } });
    return;
  }
  const schedule = await ReportScheduleModel.findByIdAndUpdate(req.params.id, parsed.data, {
    new: true,
  });
  if (!schedule) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Schedule not found' } });
    return;
  }
  res.json({ schedule: { ...schedule.toObject(), id: String(schedule._id) } });
});

reportsRouter.delete('/schedules/:id', requireRoles('Admin'), async (req, res) => {
  await ReportScheduleModel.findByIdAndDelete(req.params.id);
  res.json({ ok: true });
});
