import { describe, expect, it } from 'vitest';
import { besideYearBefore, riddenYears } from '../src/lib/riddenYears.js';

const on = (day, distance = 100) => ({ createdAt: day && `${day}T09:00:00`, distance });

describe('the years with rides', () => {
  it('come the latest first, with what was ridden in each', () => {
    const tours = [on('2024-12-31'), on('2026-01-01', 40), on('2026-06-04', null), on('')];
    expect(riddenYears(tours)).toEqual([
      { year: 2026, count: 2, km: 40 },
      { year: 2024, count: 1, km: 100 },
    ]);
  });

  it('are none without rides', () => {
    expect(riddenYears([])).toEqual([]);
  });
});

describe('a year beside the one before', () => {
  const TOURS = [
    ...[on('2024-05-01', 7), on('2025-05-20', 30), on('2025-06-04', 20), on('2025-06-05', 10)],
    ...[on('2025-11-01', 500), on('2026-05-01', 60), on('2026-06-01', 40), on('2026-06-03', 5)],
  ];
  const beside = (year, today) => besideYearBefore({ tours: TOURS, year, today });

  it('counts only the same days while it runs, and ends with the present month', () => {
    const { months, ...sums } = beside(2026, '2026-06-04');
    expect(sums).toEqual({ isRunning: true, km: 105, before: { year: 2025, km: 50 } });
    expect(months).toHaveLength(6);
    expect(months.slice(3)).toEqual([
      { month: 4, km: 0, beforeKm: 0 },
      { month: 5, km: 60, beforeKm: 30 },
      { month: 6, km: 45, beforeKm: 30 },
    ]);
  });

  it('counts all of both once it is over', () => {
    const { months, ...sums } = beside(2025, '2026-06-04');
    expect(sums).toEqual({ isRunning: false, km: 560, before: { year: 2024, km: 7 } });
    expect(months).toHaveLength(12);
    expect(months[10]).toEqual({ month: 11, km: 500, beforeKm: 0 });
  });
});
