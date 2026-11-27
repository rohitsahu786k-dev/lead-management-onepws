import {
  getProductBucket,
  PIPELINE_LANES,
  type PipelineLane,
  type ProductBucket,
} from './constants.js';

export interface LeadStatusInput {
  closeStatus?: string | null;
  forwardingStatus?: string | null;
  ownerName?: string | null;
  leadStage?: string | null;
}

export function deriveLeadStatus(lead: LeadStatusInput): string {
  if (lead.closeStatus) return lead.closeStatus;
  if (lead.forwardingStatus === 'Rejected') return 'Rejected';
  if (!lead.ownerName || lead.forwardingStatus === 'Pending') return 'Unassigned';
  if (!lead.leadStage || lead.leadStage === 'New') return 'Assigned';
  return lead.leadStage;
}

export function isLeadOpen(lead: LeadStatusInput): boolean {
  return !lead.closeStatus && lead.forwardingStatus !== 'Rejected';
}

export function derivePipelineLane(lead: LeadStatusInput): PipelineLane {
  const s = deriveLeadStatus(lead);
  if (s === 'Unassigned') return PIPELINE_LANES[0];
  if (s === 'Closed Won') return PIPELINE_LANES[5];
  if (s === 'Closed Lost' || s === 'Rejected') return PIPELINE_LANES[6];
  if (s === 'Negotiation' || s === 'Closure') return PIPELINE_LANES[4];
  if (/Proposal|Specification/i.test(s)) return PIPELINE_LANES[3];
  if (s === 'Contacted' || s === 'Qualified') return PIPELINE_LANES[2];
  return PIPELINE_LANES[1];
}

export interface ReadinessInput {
  email?: string | null;
  phone?: string | null;
  companyName?: string | null;
  subject?: string | null;
  region?: string | null;
  priority?: string | null;
  potentialValue?: number | null;
}

export interface ReadinessResult {
  score: number;
  reasons: string[];
  missingFlags: string[];
}

export function computeReadinessScore(lead: ReadinessInput): ReadinessResult {
  let score = 0;
  const reasons: string[] = [];
  const missingFlags: string[] = [];

  if (lead.email) {
    score += 15;
    reasons.push('Email present +15');
  } else {
    missingFlags.push('Missing email');
  }
  if (lead.phone) {
    score += 15;
    reasons.push('Phone present +15');
  } else {
    missingFlags.push('Missing phone');
  }
  if (lead.companyName) {
    score += 10;
    reasons.push('Account identified +10');
  } else {
    missingFlags.push('Missing account');
  }
  if (lead.subject) {
    score += 10;
    reasons.push('Requirement captured +10');
  }
  if (lead.region && lead.region !== 'Other / Unspecified') {
    score += 10;
    reasons.push('Territory known +10');
  } else {
    missingFlags.push('Territory unspecified');
  }
  if (lead.priority === 'High' || lead.priority === 'Urgent') {
    score += 20;
    reasons.push('High priority +20');
  }
  if (Number(lead.potentialValue || 0) > 0) {
    score += 20;
    reasons.push('Estimated value +20');
  }

  return { score, reasons, missingFlags };
}

/**
 * Formula-injection-safe CSV cell serializer (OWASP spreadsheet formula injection defense).
 */
export function sanitizeCsvCell(value: unknown): string {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    s = "'" + s;
  }
  return '"' + s.replace(/"/g, '""') + '"';
}

export function sanitizeSpreadsheetValue(value: unknown): string | number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) {
    return "'" + s;
  }
  return s;
}

export function formatINR(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) return '—';
  return '₹' + Math.round(amount).toLocaleString('en-IN');
}

export function formatCompactINR(amount: number | null | undefined): string {
  const n = Number(amount || 0);
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`;
  return formatINR(n);
}

export function minorToINR(minor: number | null | undefined): number {
  if (minor == null || !Number.isFinite(minor)) return 0;
  return Math.round(minor) / 100;
}

export function inrToMinor(inr: number | null | undefined): number {
  if (inr == null || !Number.isFinite(inr)) return 0;
  return Math.round(inr * 100);
}

/**
 * Monday-start week bucket in YYYY-MM-DD (clipping opening FY 2026-27 week to 2026-04-01 if needed).
 */
export function getWeekStartIST(dateStr: string, clipFyStart?: string): string {
  const d = new Date(`${dateStr.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr.slice(0, 10);
  const day = d.getUTCDay();
  d.setUTCDate(d.getUTCDate() - ((day + 6) % 7));
  const iso = d.toISOString().slice(0, 10);
  if (clipFyStart && iso < clipFyStart && dateStr >= clipFyStart) {
    return clipFyStart;
  }
  return iso;
}

export function formatMonthYear(yyyyMm: string): string {
  const d = new Date(`${yyyyMm}-01T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return yyyyMm;
  return d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function normalizeHeader(h: string): string {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function parseAmountINR(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val ?? '0').replace(/[^0-9.-]/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export function normalizeDateString(input: unknown): string {
  const s = String(input ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
}

export function getBucketForProduct(product: string): ProductBucket {
  return getProductBucket(product);
}
