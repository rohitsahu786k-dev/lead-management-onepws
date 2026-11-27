import {
  BUSINESS_UNITS,
  PRODUCT_BUCKETS,
  STAGE_WEIGHTS,
  deriveLeadStatus,
  formatMonthYear,
  getProductBucket,
  getWeekStartIST,
  isLeadOpen,
  minorToINR,
} from '@onepws/shared';
import type { ILead } from '../models/Lead.js';

const LEGACY_MONTHS = Array.from({ length: 9 }, (_, i) => `2026-${String(i + 4).padStart(2, '0')}`);

export function buildLeadQueryFilter(
  baseScope: Record<string, unknown>,
  query: Record<string, unknown>
): Record<string, unknown> {
  const filter: Record<string, unknown> = { ...baseScope };
  const andClauses: Record<string, unknown>[] = [];

  if (typeof query.q === 'string' && query.q.trim()) {
    const escaped = query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rx = new RegExp(escaped, 'i');
    andClauses.push({
      $or: [
        { leadCode: rx },
        { companyName: rx },
        { contactName: rx },
        { subject: rx },
        { email: rx },
        { phone: rx },
        { sapEnquiryNo: rx },
        { ownerName: rx },
      ],
    });
  }

  if (typeof query.company === 'string' && query.company) {
    filter.businessUnit = query.company;
  } else if (typeof query.businessUnit === 'string' && query.businessUnit) {
    filter.businessUnit = query.businessUnit;
  }
  if (typeof query.product === 'string' && query.product) {
    filter.product = query.product;
  }
  if (typeof query.source === 'string' && query.source) {
    filter.source = query.source;
  }
  if (typeof query.group === 'string' && query.group) {
    filter.enquiryGroup = query.group;
  } else if (typeof query.enquiryGroup === 'string' && query.enquiryGroup) {
    filter.enquiryGroup = query.enquiryGroup;
  }
  if (typeof query.region === 'string' && query.region) {
    filter.region = query.region;
  }
  if (typeof query.owner === 'string' && query.owner) {
    filter.ownerName = query.owner;
  }
  if (typeof query.month === 'string' && query.month) {
    filter.receivedDate = { $regex: `^${query.month.replace(/[^0-9-]/g, '')}` };
  }
  if ((typeof query.from === 'string' && query.from) || (typeof query.to === 'string' && query.to)) {
    const range: Record<string, string> = {};
    if (typeof query.from === 'string' && query.from) range.$gte = query.from;
    if (typeof query.to === 'string' && query.to) range.$lte = query.to;
    andClauses.push({ receivedDate: range });
  }

  if (andClauses.length > 0) {
    filter.$and = andClauses;
  }

  return filter;
}

export function filterByDerivedStatus(leads: ILead[], statusFilter?: string): ILead[] {
  if (!statusFilter) return leads;
  return leads.filter((l) => deriveLeadStatus(l) === statusFilter);
}

export function computeUniqueSapPotentialAndFinal(leads: ILead[]): {
  rawPotentialInr: number;
  dedupedPotentialInr: number;
  wonFinalOrderInr: number;
  weightedForecastInr: number;
  sharedSapIds: string[];
} {
  let rawPotentialInr = 0;
  let weightedForecastInr = 0;
  const sapPotentialMap = new Map<string, number>();
  const sapFinalWonMap = new Map<string, number>();
  const sapLeadCounts = new Map<string, number>();

  let nonSapPotential = 0;
  let nonSapFinalWon = 0;

  for (const l of leads) {
    const pot = minorToINR(l.potentialValueMinor);
    const fin = minorToINR(l.finalOrderValueMinor);
    rawPotentialInr += pot;

    if (l.sapEnquiryNo) {
      sapLeadCounts.set(l.sapEnquiryNo, (sapLeadCounts.get(l.sapEnquiryNo) || 0) + 1);
      // Keep max recorded value per unique SAP ID rather than summing duplicates
      sapPotentialMap.set(l.sapEnquiryNo, Math.max(sapPotentialMap.get(l.sapEnquiryNo) || 0, pot));
      if (l.closeStatus === 'Closed Won') {
        sapFinalWonMap.set(l.sapEnquiryNo, Math.max(sapFinalWonMap.get(l.sapEnquiryNo) || 0, fin));
      }
    } else {
      nonSapPotential += pot;
      if (l.closeStatus === 'Closed Won') {
        nonSapFinalWon += fin;
      }
    }

    if (isLeadOpen(l) && pot > 0) {
      const weight = STAGE_WEIGHTS[l.leadStage || 'New'] ?? 0.1;
      weightedForecastInr += pot * weight;
    }
  }

  let dedupedPotentialInr = nonSapPotential;
  for (const v of sapPotentialMap.values()) dedupedPotentialInr += v;

  let wonFinalOrderInr = nonSapFinalWon;
  for (const v of sapFinalWonMap.values()) wonFinalOrderInr += v;

  const sharedSapIds = [...sapLeadCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([sap]) => sap);

  return {
    rawPotentialInr,
    dedupedPotentialInr,
    wonFinalOrderInr,
    weightedForecastInr,
    sharedSapIds,
  };
}

export function buildSeries(leads: ILead[], mode: 'month' | 'week') {
  const keys =
    mode === 'month'
      ? [...new Set([...LEGACY_MONTHS, ...leads.map((l) => l.receivedDate.slice(0, 7))])].sort()
      : [...new Set(leads.map((l) => getWeekStartIST(l.receivedDate, '2026-04-01')))].sort();

  return keys.map((key) => {
    const row: Record<string, string | number> = {
      key,
      label: mode === 'month' ? formatMonthYear(key).split(' ')[0] : key.slice(5),
      fullLabel: mode === 'month' ? formatMonthYear(key) : key,
      total: 0,
    };
    let total = 0;
    for (const b of PRODUCT_BUCKETS) {
      const c = leads.filter(
        (l) =>
          (mode === 'month'
            ? l.receivedDate.slice(0, 7)
            : getWeekStartIST(l.receivedDate, '2026-04-01')) === key &&
          getProductBucket(l.product) === b
      ).length;
      row[b] = c;
      total += c;
    }
    row.total = total;
    return row;
  });
}

export function computeGroupCounts(leads: ILead[], getter: (l: ILead) => string) {
  const map = new Map<string, number>();
  for (const l of leads) {
    const k = getter(l) || 'Not updated';
    map.set(k, (map.get(k) || 0) + 1);
  }
  return [...map.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

export function computeSourceProductMatrix(leads: ILead[], allSources: string[]) {
  const sourceList = [...new Set([...allSources, ...leads.map((l) => l.source)])];
  return sourceList.map((source) => {
    const counts: Record<string, number> = {};
    let total = 0;
    for (const b of PRODUCT_BUCKETS) {
      const c = leads.filter((l) => l.source === source && getProductBucket(l.product) === b).length;
      counts[b] = c;
      total += c;
    }
    return { source, counts, total };
  });
}

export function computeOwnerReport(leads: ILead[]) {
  const byOwner = new Map<string, ILead[]>();
  for (const l of leads) {
    const k = l.ownerName || 'Unassigned';
    const arr = byOwner.get(k) || [];
    arr.push(l);
    byOwner.set(k, arr);
  }
  return [...byOwner.entries()]
    .map(([ownerName, list]) => {
      const financials = computeUniqueSapPotentialAndFinal(list);
      return {
        ownerName,
        assigned: list.length,
        forwarded: list.filter((l) => l.forwardingStatus === 'Done').length,
        stageUpdated: list.filter((l) => l.leadStage && l.leadStage !== 'New').length,
        won: list.filter((l) => l.closeStatus === 'Closed Won').length,
        lost: list.filter((l) => l.closeStatus === 'Closed Lost').length,
        rawPotentialInr: financials.rawPotentialInr,
        dedupedPotentialInr: financials.dedupedPotentialInr,
        finalOrderInr: financials.wonFinalOrderInr,
      };
    })
    .sort((a, b) => b.assigned - a.assigned);
}

export function computeSlaMetrics(leads: ILead[], firstResponseSlaHours: number) {
  const tracked = leads.filter((l) => l.assignedAt && l.firstContactAt);
  const responseHours = tracked
    .map((l) => (l.firstContactAt!.getTime() - l.assignedAt!.getTime()) / 3600000)
    .filter((h) => h >= 0)
    .sort((a, b) => a - b);

  const percentile = (arr: number[], p: number) => {
    if (arr.length === 0) return null;
    const idx = Math.min(arr.length - 1, Math.floor(arr.length * p));
    return Number(arr[idx].toFixed(1));
  };

  const breaches = leads.filter(
    (l) =>
      l.assignedAt &&
      !l.firstContactAt &&
      isLeadOpen(l) &&
      Date.now() - l.assignedAt.getTime() >= firstResponseSlaHours * 3600000
  ).length;

  return {
    trackedCount: tracked.length,
    medianFirstResponseHours: percentile(responseHours, 0.5),
    p90FirstResponseHours: percentile(responseHours, 0.9),
    activeBreaches: breaches,
    businessUnitMix: BUSINESS_UNITS.map((bu) => ({
      businessUnit: bu,
      domestic: leads.filter((l) => l.businessUnit === bu && l.enquiryGroup === 'Domestic').length,
      export: leads.filter((l) => l.businessUnit === bu && l.enquiryGroup === 'Export').length,
      total: leads.filter((l) => l.businessUnit === bu).length,
    })),
  };
}
