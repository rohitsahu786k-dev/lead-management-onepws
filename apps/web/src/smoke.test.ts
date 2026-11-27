import { describe, it, expect } from 'vitest';
import { buildQueryString, getExportUrl } from './lib/api';

describe('Web API helpers', () => {
  it('builds clean query strings and export URLs', () => {
    expect(buildQueryString({ company: 'ONEPWS', q: '', page: 2 })).toBe('?company=ONEPWS&page=2');
    expect(getExportUrl('leads', 'csv', { company: 'ONEPWS' })).toContain(
      '/reports/export?company=ONEPWS&kind=leads&format=csv'
    );
  });
});
