import { describe, expect, it } from 'vitest';
import { lastDate, tripsByTime } from '../src/lib/tripSummaries.js';

const trip = (id, changes) => ({ id, name: id, dayCount: 3, updatedAt: '', ...changes });

describe('trips in the list', () => {
  it('are over from the day after their last one', () => {
    const [ends, over, undated] = [
      trip('ends today', { startDate: '2027-06-04' }),
      trip('over', { startDate: '2027-06-03' }),
      trip('undated'),
    ];

    expect(lastDate({ startDate: '2027-06-04', dayCount: 3 })).toBe('2027-06-06');
    expect(tripsByTime([over, ends, undated], { today: '2027-06-06' })).toEqual({
      ahead: [ends, undated],
      over: [over],
    });
  });
});
