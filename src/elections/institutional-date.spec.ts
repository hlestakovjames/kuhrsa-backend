import { parseInstitutionalDate } from './institutional-date';

describe('parseInstitutionalDate', () => {
  it('interprets date-only values as midnight in Africa/Nairobi', () => {
    expect(parseInstitutionalDate('2026-12-05').toISOString()).toBe('2026-12-04T21:00:00.000Z');
  });

  it('interprets local minute-precision values in Africa/Nairobi', () => {
    expect(parseInstitutionalDate('2026-12-05T10:20').toISOString()).toBe('2026-12-05T07:20:00.000Z');
  });

  it('preserves local values that already include seconds', () => {
    expect(parseInstitutionalDate('2026-12-05T10:20:30').toISOString()).toBe('2026-12-05T07:20:30.000Z');
  });

  it('preserves fractional seconds for local date-times', () => {
    expect(parseInstitutionalDate('2026-12-05T10:20:30.125').toISOString()).toBe('2026-12-05T07:20:30.125Z');
  });

  it('preserves an explicit UTC offset', () => {
    expect(parseInstitutionalDate('2026-12-05T10:20:30+05:00').toISOString()).toBe('2026-12-05T05:20:30.000Z');
    expect(parseInstitutionalDate('2026-12-05T10:20:30Z').toISOString()).toBe('2026-12-05T10:20:30.000Z');
  });

  it('rejects invalid calendar dates and malformed date-times', () => {
    expect(Number.isNaN(parseInstitutionalDate('2026-02-30').getTime())).toBe(true);
    expect(Number.isNaN(parseInstitutionalDate('2026-12-05T10:20:30:123').getTime())).toBe(true);
    expect(Number.isNaN(parseInstitutionalDate('2026-12-05T25:20').getTime())).toBe(true);
  });
});
