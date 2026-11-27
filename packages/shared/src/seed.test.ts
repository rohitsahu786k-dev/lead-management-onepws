import { describe, it, expect } from 'vitest';
import { generateDemoSeedLeads } from './seed.js';
import { sanitizeCsvCell, computeReadinessScore } from './utils.js';

describe('524-row demo seed baseline integrity', () => {
  const leads = generateDemoSeedLeads();

  it('produces exact 524 rows with exact BU, forwarding, and group counts', () => {
    expect(leads).toHaveLength(524);
    expect(leads.filter((l) => l.businessUnit === 'ONEPWS')).toHaveLength(291);
    expect(leads.filter((l) => l.businessUnit === 'PWS Floor')).toHaveLength(153);
    expect(leads.filter((l) => l.businessUnit === 'WMSPL')).toHaveLength(80);
    expect(leads.filter((l) => l.forwardingStatus === 'Done')).toHaveLength(516);
    expect(leads.filter((l) => l.forwardingStatus === 'Rejected')).toHaveLength(8);
    expect(leads.filter((l) => l.enquiryGroup === 'Domestic')).toHaveLength(365);
    expect(leads.filter((l) => l.enquiryGroup === 'Export')).toHaveLength(159);
  });

  it('preserves shared SAP ID 900097 across 6 leads', () => {
    const shared = leads.filter((l) => l.sapEnquiryNo === '900097');
    expect(shared.map((l) => l.leadCode)).toEqual([
      'L-0063',
      'L-0140',
      'L-0197',
      'L-0198',
      'L-0199',
      'L-0200',
    ]);
  });

  it('prevents CSV formula injection', () => {
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(sanitizeCsvCell('+1234')).toBe('"\'+1234"');
    expect(sanitizeCsvCell('-1234')).toBe('"\'-1234"');
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe('"\'@SUM(A1:A2)"');
    expect(sanitizeCsvCell('Normal text')).toBe('"Normal text"');
  });

  it('computes transparent readiness score', () => {
    const res = computeReadinessScore({
      email: 'a@b.com',
      phone: '9876543210',
      companyName: 'Acme',
      subject: 'CD RFQ',
      region: 'North India',
      priority: 'High',
      potentialValue: 500000,
    });
    expect(res.score).toBe(100);
    expect(res.missingFlags).toHaveLength(0);
  });
});
