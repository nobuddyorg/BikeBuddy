import { describe, it, expect } from 'vitest';
import { figuresOfTrip, visibleFigures, wholeFigures } from '../src/lib/shareFigures.js';

const tour = (changes) => ({
  id: 'a',
  name: 'a',
  createdAt: '2026-07-01T00:00:00.000Z',
  ...changes,
});
const kinds = (figures) => figures.map(({ kind }) => kind);

describe('wholeFigures', () => {
  it('sums up several tours', () => {
    const tours = [
      tour({ distance: 100, elevationGain: 900, movingSeconds: 3600 }),
      tour({ distance: 50.5, elevationGain: 100, movingSeconds: 60 }),
    ];
    expect(wholeFigures(tours.map((one) => ({ tour: one })))).toEqual([
      { kind: 'count', value: 2 },
      { kind: 'distance', value: 150.5 },
      { kind: 'elevationGain', value: 1000 },
      { kind: 'movingSeconds', value: 3660 },
    ]);
  });

  it('does not count a single one, and leaves out what is unknown', () => {
    const old = tour({ distance: 12, elevationGain: null, movingSeconds: null });
    expect(wholeFigures([{ tour: old }])).toEqual([{ kind: 'distance', value: 12 }]);
    // Flat is known.
    expect(kinds(wholeFigures([{ tour: tour({ distance: 1, elevationGain: 0 }) }]))).toEqual([
      'distance',
      'elevationGain',
    ]);
  });

  const planned = (distance) => ({
    tour: { id: 'p', name: 'p', distance },
    isPlanned: true,
  });

  it('counts what was ridden, and says of how much beside planned routes', () => {
    const ride = { tour: tour({ distance: 100, elevationGain: 900, movingSeconds: 3600 }) };
    expect(wholeFigures([ride, planned(50), planned(undefined)])).toEqual([
      { kind: 'count', value: 1, total: 3 },
      { kind: 'distance', value: 100, total: 150 },
      { kind: 'elevationGain', value: 900 },
      { kind: 'movingSeconds', value: 3600 },
    ]);
  });

  it('counts all where nothing is ridden yet', () => {
    expect(wholeFigures([planned(50), planned(30)])).toEqual([
      { kind: 'count', value: 2 },
      { kind: 'distance', value: 80 },
    ]);
  });
});

describe('figuresOfTrip', () => {
  const figures = [
    { kind: 'count', value: 2 },
    { kind: 'distance', value: 150 },
  ];

  it('counts the days of the trip, not its rides', () => {
    expect(figuresOfTrip(figures, 4)).toEqual([
      { kind: 'days', value: 4 },
      { kind: 'distance', value: 150 },
    ]);
  });

  it('does not count a single day', () => {
    expect(kinds(figuresOfTrip(figures, 1))).toEqual(['distance']);
  });
});

describe('visibleFigures', () => {
  // A tenth of a degree north is 11.1 kilometres.
  const line = (...parts) => ({ id: 'a', parts });
  const north = (from, to) => [
    [from, 8],
    [to, 8],
  ];

  it('measures only what the picture shows, over the gaps of a line too', () => {
    const [distance, ...others] = visibleFigures([line(north(48, 48.1), north(49, 49.2))]);
    expect(others).toEqual([]);
    expect(distance.kind).toBe('distance');
    expect(distance.value).toBeCloseTo(33.36, 2);
  });

  it('never tells the climb or the time, which would give away what is hidden', () => {
    const figures = visibleFigures([line(north(48, 48.1)), line(north(48, 48.1))]);
    expect(kinds(figures)).toEqual(['count', 'distance']);
    expect(figures[0].value).toBe(2);
    expect(figures[1].value).toBeCloseTo(22.24, 2);
  });

  it('measures the ridden lines, and all of them beside planned ones', () => {
    const ride = line(north(48, 48.1));
    const plan = { ...line(north(48, 48.2)), isPlanned: true };
    const [count, distance] = visibleFigures([ride, plan]);
    expect(count).toEqual({ kind: 'count', value: 1, total: 2 });
    expect(distance.value).toBeCloseTo(11.12, 2);
    expect(distance.total).toBeCloseTo(33.36, 2);
    expect(visibleFigures([plan, plan])[0]).toEqual({ kind: 'count', value: 2 });
  });
});
