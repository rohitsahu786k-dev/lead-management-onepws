import { describe, it, expect } from 'vitest';
import { buildRetryBackoff } from './index.js';

describe('Worker backoff & resilience', () => {
  it('computes exponential backoff with jitter capped at 60s', () => {
    const a1 = buildRetryBackoff(1);
    const a2 = buildRetryBackoff(2);
    const a10 = buildRetryBackoff(10);
    expect(a1).toBeGreaterThanOrEqual(2000);
    expect(a2).toBeGreaterThanOrEqual(4000);
    expect(a10).toBeLessThanOrEqual(60500);
  });
});
