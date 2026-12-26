import { describe, expect, it } from 'vitest';
import { dayFigures, sumOfFigures } from '../src/lib/tripFigures.js';
import { IDS, smallTrip } from './smallTrip.js';

const { RIDE_OUT, RIDE_HOME } = IDS;
const at = (lat) => ({ lat, lon: 8 });
const KNOWN = { distanceKm: 210.4, durationSeconds: 14400 };

/** One degree north are 111.2 km, and 144.6 km by road. */
const oneDay = {
  ...smallTrip(),
  start: at(48),
  days: [{ id: 'd1', stops: [at(49)], end: { kind: 'place', ...at(48.5) } }],
};

describe('the figures of the days', () => {
  it('are those of the route', () => {
    const routes = new Map([
      [RIDE_OUT, { routeId: 'out', route: { routeId: 'out', ...KNOWN, climbMetres: 900 } }],
      [RIDE_HOME, { routeId: 'home' }],
    ]);
    const figures = dayFigures(smallTrip(), routes);

    expect([...figures.keys()]).toEqual([RIDE_OUT, RIDE_HOME]);
    expect(figures.get(RIDE_OUT)).toEqual({ ...KNOWN, isEstimate: false });
    expect(figures.get(RIDE_HOME).isEstimate).toBe(true);
  });

  it('are estimated along all places of the day until there is a route', () => {
    const { distanceKm, durationSeconds, isEstimate } = dayFigures(
      oneDay,
      new Map([['d1', { routeId: '' }]]),
    ).get('d1');

    expect(isEstimate).toBe(true);
    expect(distanceKm).toBeCloseTo(150.1 * 1.5, 0);
    expect(durationSeconds / 3600).toBeCloseTo(distanceKm / 55, 5);
  });
});

describe('the sum of days', () => {
  const estimate = { distanceKm: 100, durationSeconds: 6000, isEstimate: true };
  const known = { ...KNOWN, isEstimate: false };

  it('adds up, and is an estimate as soon as one day is', () => {
    expect(sumOfFigures([estimate, known])).toEqual({
      distanceKm: 310.4,
      durationSeconds: 20400,
      isEstimate: true,
    });
    expect(sumOfFigures([known, known]).isEstimate).toBe(false);
  });

  it('of no days is nothing', () => {
    expect(sumOfFigures([])).toEqual({ distanceKm: 0, durationSeconds: 0, isEstimate: false });
  });
});
