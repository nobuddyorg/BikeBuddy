import { describe, expect, it } from 'vitest';
import { formatTripDates, isOver, lastDate } from '../src/lib/tripSummaries.js';

const trip = (id, changes) => ({ id, name: id, dayCount: 3, updatedAt: '', ...changes });

describe('trips in the list', () => {
  it('say their dates wherever the rider is, and only once what both have in common', () => {
    const inJune = { startDate: '2027-06-03', dayCount: 6 };

    // The spaces round the dash are thin ones in some versions of the locale data.
    expect(formatTripDates(inJune, 'en-GB').replace(/\s*–\s*/, ' – ')).toBe('3 – 8 Jun 2027');
    expect(formatTripDates({ ...inJune, dayCount: 1 }, 'en-GB')).toBe('3 Jun 2027');
  });

  it('are over from the day after their last one', () => {
    const [ends, over, undated] = [
      trip('ends today', { startDate: '2027-06-04' }),
      trip('over', { startDate: '2027-06-03' }),
      trip('undated'),
    ];

    expect(lastDate({ startDate: '2027-06-04', dayCount: 3 })).toBe('2027-06-06');
    const today = '2027-06-06';
    expect([ends, over, undated].map((summary) => isOver(summary, today))).toEqual([
      false,
      true,
      false,
    ]);
  });
});
