import { describe, it, expect } from 'vitest';

import { addDays, dateOf, daysBetween, isDate } from '../src/lib/localDates.js';

describe('addDays and daysBetween', () => {
  it('count calendar days over the end of a month, a leap day and the change to summer time', () => {
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-03-27', 2)).toBe('2027-03-29');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(daysBetween('2027-03-27', '2027-03-29')).toBe(2);
    expect(daysBetween('2027-06-04', '2027-06-01')).toBe(-3);
  });
});

describe('isDate', () => {
  it('takes days there are, from 2000 to 2100', () => {
    for (const date of ['2000-01-01', '2028-02-29', '2099-12-31', '2100-12-31']) {
      expect(isDate(date)).toBe(true);
    }
  });

  it('refuses everything else', () => {
    const others = [
      '2027-02-29',
      '2027-06-31',
      '2027-13-01',
      '1999-12-31',
      '2101-01-01',
      '2027-6-4',
      ' 2027-06-04',
      '2027-06-04T00:00',
      '',
      20270604,
      undefined,
      ['2027-06-04'],
      // From a file, which can hold what no code writes.
      { toString: {} },
    ];
    for (const other of others) expect(isDate(other)).toBe(false);
  });
});

describe('dateOf', () => {
  it('writes a day, or nothing for one there is not', () => {
    expect(dateOf({ year: 2027, month: 6, day: 4 })).toBe('2027-06-04');
    expect(dateOf({ year: 2027, month: 6, day: 31 })).toBe('');
    expect(dateOf({ year: 2027, month: 0, day: 1 })).toBe('');
  });
});
