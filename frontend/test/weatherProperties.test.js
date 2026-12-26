import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { addDays } from '../src/lib/localDates.js';
import { tripHints } from '../src/lib/tripHints.js';
import { applyOperations } from '../src/lib/tripOperations.js';
import { stepsOf } from '../src/lib/wayInTime.js';
import { weatherHints } from '../src/lib/weatherHints.js';
import { hoursAt, placeKey } from '../src/lib/weatherHours.js';
import { weatherPlaces } from '../src/lib/weatherPlaces.js';
import { TRIP_BODY } from './trips.js';
import { forecastOf, known, knownTrip, RAIN, unbooked } from './weather.setup.js';

const FROM = '2027-06-01';

describe('the places asked about', () => {
  it('leave no part of any way without weather', () => {
    const anywhere = fc.record({
      lat: fc.double({ min: 36, max: 66, noNaN: true }),
      lon: fc.double({ min: -9, max: 30, noNaN: true }),
    });
    const near = fc.tuple(
      ...[1, 2, 3].map(() =>
        fc.record({
          north: fc.double({ min: -2, max: 2, noNaN: true }),
          east: fc.double({ min: -2, max: 2, noNaN: true }),
        }),
      ),
    );
    fc.assert(
      fc.property(anywhere, near, ({ lat, lon }, moves) => {
        const [stop, night, next] = moves.map(({ north, east }) => ({
          lat: lat + north,
          lon: lon + east,
        }));
        const [first, second] = TRIP_BODY.days;
        const trip = {
          ...TRIP_BODY,
          start: { name: 'S', lat, lon },
          days: [
            { ...first, stops: [{ ...first.stops[0], ...stop }], end: { kind: 'place', ...night } },
            { ...second, stops: [], end: { kind: 'place', ...next } },
          ],
        };
        const known = knownTrip(trip);
        const places = weatherPlaces(known);
        const forecast = forecastOf({ places });

        expect(new Set(places.map(placeKey)).size).toBe(places.length);
        for (const [dayId, schedule] of known.schedules) {
          const { route } = known.routes.get(dayId);
          for (const { place } of stepsOf({ schedule, route })) {
            const hour = hoursAt({ forecast, place, date: '2027-06-04', minute: 600 });
            expect(hour).not.toHaveProperty('unknown');
          }
        }
      }),
      { numRuns: 40 },
    );
  });
});

describe('with all other hints', () => {
  it('rain comes behind the bookings, and every button can be pressed', () => {
    const weather = fc.array(
      fc.constantFrom(
        {},
        RAIN,
        { wind_gusts_10m: 80 },
        { weather_code: 71 },
        { precipitation: null },
      ),
      { minLength: 16 * 4, maxLength: 16 * 4 },
    );
    const DANGERS = ['storm', 'thunderstorm', 'ice', 'slippery', 'frost'];
    fc.assert(
      fc.property(
        weather,
        fc.integer({ min: -7, max: 17 }),
        fc.integer({ min: 0, max: 1439 }),
        fc.boolean(),
        (quarters, daysAhead, nowMinute, isBooked) => {
          const startDate = addDays(FROM, daysAhead);
          const trip = { ...(isBooked ? TRIP_BODY : unbooked()), startDate };
          const all = known(
            ({ date, hour }) => {
              const day = (Date.parse(date) - Date.parse(FROM)) / 86_400_000;
              return quarters[day * 4 + Math.floor((hour - 1) / 6)] ?? {};
            },
            { trip, nowMinute },
          );
          const found = weatherHints(all);
          const hints = tripHints({
            ...{ trip, loads: new Map(), fits: [], today: FROM, features: [], found },
          });

          for (const hint of found) {
            if (hint.dayId) expect(all.dates.get(hint.dayId) >= FROM).toBe(true);
            if (hint.dialog) expect(DANGERS).toContain(hint.kind);
            else expect(applyOperations(trip, [hint.operation]).skipped).toEqual([]);
            if (hint.kind !== 'dryStart') continue;
            expect(isBooked).toBe(false);
            expect(hint.values.date > FROM).toBe(true);
            expect(addDays(hint.values.date, 5) <= addDays(FROM, 7)).toBe(true);
          }
          const isDanger = hints.map(({ kind }) => DANGERS.includes(kind));
          expect(isDanger.lastIndexOf(true)).toBeLessThanOrEqual(
            isDanger.includes(false) ? isDanger.indexOf(false) : hints.length,
          );
        },
      ),
      { numRuns: 40 },
    );
  });
});
