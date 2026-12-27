import { expect, it } from 'vitest';
import { onThisDay } from '../src/lib/onThisDay.js';

const on = (when) => ({ id: when, name: '', createdAt: `${when.replace(' ', 'T')}:00` });
const found = (days, today) => onThisDay({ tours: days.map(on), today });

it('finds the rides of this day in earlier years, the latest year first', () => {
  const days = ['2023-06-04 09:00', '2025-06-04 14:00', '2025-06-04 08:00', '2025-06-05 08:00'];
  expect(found([...days, '2026-06-04 08:00', '2025-07-04 08:00'], '2026-06-04')).toEqual([
    { years: 1, tourIds: ['2025-06-04 08:00', '2025-06-04 14:00'] },
    { years: 3, tourIds: ['2023-06-04 09:00'] },
  ]);
});

it('remembers a leap day the day before in a year without one', () => {
  const days = ['2024-02-29 09:00', '2024-02-28 09:00'];
  expect(found(days, '2026-02-28')).toEqual([{ years: 2, tourIds: days.toReversed() }]);
  expect(found(days, '2028-02-28')).toEqual([{ years: 4, tourIds: ['2024-02-28 09:00'] }]);
  expect(found(days, '2028-02-29')).toEqual([{ years: 4, tourIds: ['2024-02-29 09:00'] }]);
  expect(found(days, '2026-02-27')).toEqual([]);
});

it('finds nothing without rides, and none without a date', () => {
  expect(found([], '2026-06-04')).toEqual([]);
  const undated = { id: 'a', name: '', createdAt: '' };
  expect(onThisDay({ tours: [undated], today: '2026-06-04' })).toEqual([]);
});
