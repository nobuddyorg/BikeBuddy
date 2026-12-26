import { describe, it, expect } from 'vitest';
import { dayDates } from '../src/lib/tripDays.js';
import { matchTours } from '../src/lib/tourMatching.js';
import { takesLessThan } from './duration.js';
import { fullTripBody } from './trips.js';

describe('matching the rides of four weeks', () => {
  it('takes no time worth waiting for, however many points they have', () => {
    const trip = fullTripBody();
    const dates = dayDates(trip);
    // Winding across the whole trip, so that no box spares any of them.
    const winding = (count) =>
      Array.from({ length: count }, (_, step) => {
        const share = step / count;
        return [50 - 7 * share + 0.02 * Math.sin(step / 9), 7 + 9 * share];
      });
    const [outline, recorded] = [winding(400), winding(5000)];
    const routes = new Map(
      trip.days.map(({ id }) => [id, { routeId: id, route: { outline, distanceKm: 900 } }]),
    );
    const tours = trip.days.map(({ id }) => ({ id, date: dates.get(id), parts: [recorded] }));
    const known = { trip, dates, routes, tours };
    expect(matchTours(known)).toHaveLength(28);
    // A phone is about five times slower.
    expect(takesLessThan(1000, () => matchTours(known))).toBe(true);
  });
});
