import { describe, it, expect } from 'vitest';
import { computeTourStats } from '../src/lib/stats.js';

describe('computeTourStats', () => {
  it('has nothing to say about an empty list', () => {
    expect(computeTourStats([])).toEqual({
      distance: 0,
      count: 0,
      average: 0,
      longestTour: undefined,
      perYear: [],
    });
  });

  it('sums distance and count', () => {
    const tours = [
      { id: 'a', distance: 20, createdAt: '2026-01-01T00:00:00Z' },
      { id: 'b', distance: 30, createdAt: '2026-02-01T00:00:00Z' },
    ];
    expect(computeTourStats(tours)).toMatchObject({ distance: 50, count: 2, average: 25 });
  });

  it('finds the longest ride', () => {
    const tours = [
      { id: 'a', name: 'Short', distance: 10, createdAt: '2026-01-01T00:00:00Z' },
      { id: 'b', name: 'Long', distance: 100, createdAt: '2026-02-01T00:00:00Z' },
      { id: 'c', name: 'Medium', distance: 50, createdAt: '2026-03-01T00:00:00Z' },
    ];
    expect(computeTourStats(tours).longestTour.id).toBe('b');
  });

  it('keeps the first of equally long rides as the longest', () => {
    const tours = [
      { id: 'first', distance: 50, createdAt: '2026-01-01T00:00:00Z' },
      { id: 'second', distance: 50, createdAt: '2026-02-01T00:00:00Z' },
    ];
    expect(computeTourStats(tours).longestTour.id).toBe('first');
  });

  it('groups distance and count per year, newest first', () => {
    const tours = [
      { id: 'a', distance: 20, createdAt: '2024-01-01T00:00:00Z' },
      { id: 'b', distance: 30, createdAt: '2024-06-01T00:00:00Z' },
      { id: 'c', distance: 10, createdAt: '2026-01-01T00:00:00Z' },
    ];
    expect(computeTourStats(tours).perYear).toEqual([
      { year: 2026, distance: 10, count: 1 },
      { year: 2024, distance: 50, count: 2 },
    ]);
  });

  it('treats a missing distance as zero without breaking the average', () => {
    const tours = [
      { id: 'a', createdAt: '2026-01-01T00:00:00Z' },
      { id: 'b', distance: 40, createdAt: '2026-01-02T00:00:00Z' },
    ];
    expect(computeTourStats(tours)).toMatchObject({ distance: 40, average: 20 });
  });

  it.each(['not-a-date', undefined])('counts a ride of %s in no year', (createdAt) => {
    const stats = computeTourStats([{ id: 'a', distance: 10, createdAt }]);
    expect(stats.perYear).toEqual([]);
    expect(stats.distance).toBe(10); // still counted toward the total
  });
});
