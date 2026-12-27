import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { computeTourStats } from '../src/lib/stats.js';
import { formatDuration, formatDistance } from '../src/lib/format.js';
import { parseAppUrl, buildAppUrl } from '../src/lib/url.js';
import { inOrder } from '../src/lib/tours.js';

const tour = fc.record({
  id: fc.uuid(),
  name: fc.option(fc.string(), { nil: undefined }),
  distance: fc.option(fc.double({ min: 0, max: 5000, noNaN: true }), { nil: undefined }),
  createdAt: fc.option(
    fc
      .date({ min: new Date('2000-01-01'), max: new Date('2040-01-01'), noInvalidDate: true })
      .map((d) => d.toISOString()),
    { nil: undefined },
  ),
});
const tours = fc.array(tour, { maxLength: 60 });

describe('computeTourStats (properties)', () => {
  it('totals are the sums of their parts', () => {
    fc.assert(
      fc.property(tours, (list) => {
        const stats = computeTourStats(list);
        const distanceOf = (entries) =>
          entries.reduce((sum, entry) => sum + (entry.distance || 0), 0);
        expect(stats.count).toBe(list.length);
        expect(stats.distance).toBeCloseTo(distanceOf(list), 6);
        const perYearDistance = distanceOf(stats.perYear);
        const perYearCount = stats.perYear.reduce((sum, year) => sum + year.count, 0);
        const dated = list.filter((tour) => tour.createdAt);
        expect(perYearCount).toBe(dated.length);
        expect(perYearDistance).toBeCloseTo(distanceOf(dated), 6);
      }),
    );
  });

  it('the longest tour is at least as long as every other', () => {
    fc.assert(
      fc.property(tours, (list) => {
        fc.pre(list.length > 0);
        const { longestTour } = computeTourStats(list);
        for (const tour of list)
          expect(longestTour.distance || 0).toBeGreaterThanOrEqual(tour.distance || 0);
      }),
    );
  });
});

describe('format (properties)', () => {
  it('formatDuration rounds to minutes and splits them into hours and minutes', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10 * 24 * 3600 }), (seconds) => {
        const text = formatDuration(seconds, 'en-GB').replace(/\s/gu, ' ');
        const match = /^(?:(\d+) hrs? )?(\d+) mins?$/.exec(text);
        expect(match).not.toBeNull();
        const [, hours = '0', minutes] = match;
        expect(Number(minutes)).toBeLessThan(60);
        expect(Number(hours) * 60 + Number(minutes)).toBe(Math.round(seconds / 60));
      }),
    );
  });

  it('formatDistance parses back to within its rounding', () => {
    fc.assert(
      fc.property(fc.double({ min: 0, max: 100_000, noNaN: true }), (km) => {
        // en-GB groups thousands with commas; strip them to read the number back.
        const shown = Number.parseFloat(formatDistance(km, 'en-GB').replaceAll(',', ''));
        expect(Math.abs(shown - km)).toBeLessThanOrEqual(km < 10 ? 0.05 + 1e-9 : 0.5 + 1e-9);
      }),
    );
  });
});

describe('URL state (properties)', () => {
  const id = fc.option(fc.string({ minLength: 1 }), { nil: '' });
  // A tour opened from a collection hides it in the address.
  const opened = fc.oneof(
    fc.record({ tourId: id }),
    fc.record({ collectionId: fc.string({ minLength: 1 }), dayId: id }),
    fc.record({
      collectionId: fc.string({ minLength: 1 }),
      view: fc.constantFrom('today', 'look-back'),
    }),
    fc.record({ place: fc.constantFrom('tours', 'collections', 'map') }),
  );
  const nothingOpened = { tourId: '', collectionId: '', dayId: '', view: '', place: 'tours' };
  const filters = fc.record({
    sort: fc.constantFrom('', 'date-asc', 'name-asc', 'name-desc', 'length-desc', 'length-asc'),
    search: fc.option(fc.string({ minLength: 1 }), { nil: '' }),
    inView: fc.boolean(),
    // Open, it takes the tour's place in the address (url.test.js).
    adminPage: fc.constant(false),
  });
  const state = fc
    .tuple(opened, filters)
    .map(([ids, rest]) => ({ ...nothingOpened, ...ids, ...rest }));

  it('buildAppUrl -> parseAppUrl round-trips every state', () => {
    fc.assert(
      fc.property(state, (urlState) => {
        const url = new URL(buildAppUrl(urlState, '/BikeBuddy/'), 'https://nobuddy.org');
        expect(url.pathname).toBe('/BikeBuddy/');
        expect(parseAppUrl(url.search, url.hash)).toEqual(urlState);
      }),
    );
  });
});

describe('tour list (properties)', () => {
  const sortKey = fc.constantFrom(
    'date-desc',
    'date-asc',
    'name-asc',
    'name-desc',
    'length-desc',
    'length-asc',
  );

  it('sorting is a permutation of the input', () => {
    fc.assert(
      fc.property(tours, sortKey, (list, sort) => {
        const out = inOrder(list, { sort, locale: 'en-GB' });
        expect(out).toHaveLength(list.length);
        expect(new Set(out)).toEqual(new Set(list));
      }),
    );
  });
});
