import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { joinRefused, mayHaveBeenTrip, suggestTrips } from '../src/lib/tripSuggestion.js';

const HOME = [50.1, 8.7];
const NEAR_HOME = [50.3, 8.7];
const COLMAR = [48.08, 7.36];
const FREIBURG = [47.99, 7.85];
const BASEL = [47.56, 7.59];
const TODAY = '2026-12-26';

/** 'YYYY-MM-DD', or with an hour: one ride of 100 km from place to place. */
const ride = (when, [from, to], more = {}) => {
  const [day, hour = '09'] = when.split(' ');
  return {
    ...{ id: when, name: `Ride of ${when}`, distance: 100 },
    createdAt: `${day}T${hour}:00:00`,
    heatmapData: [from, [49, 8], to],
    ...more,
  };
};
const round = (when) => ride(when, [HOME, HOME]);
const AT_HOME = ['2026-05-03', '2026-05-10', '2026-05-11', '2026-05-12'].map(round);
const TRIP = [
  ride('2026-06-04', [HOME, COLMAR]),
  ride('2026-06-05', [COLMAR, FREIBURG]),
  ride('2026-06-06', [FREIBURG, HOME]),
];

const suggest = (tours, known = {}) =>
  suggestTrips({ tours, taken: [], refused: [], today: TODAY, ...known });
const idsOf = (suggestions) => suggestions.map(({ tourIds }) => tourIds);

describe('a trip that is suggested', () => {
  it('is rides on days in a row, each from where the one before ended, far from home', () => {
    expect(suggest([...TRIP.toReversed(), ...AT_HOME])).toEqual([
      {
        ...{ startDate: '2026-06-04', dayCount: 3, km: 300 },
        tourIds: ['2026-06-04', '2026-06-05', '2026-06-06'],
      },
    ]);
  });

  it('may be round trips from one place, whatever is known of their length', () => {
    const [saturday, sunday] = ['2026-07-04', '2026-07-05'].map((day) =>
      ride(day, [BASEL, BASEL], { distance: null }),
    );
    expect(suggest([...AT_HOME, saturday, sunday])).toEqual([
      { startDate: '2026-07-04', dayCount: 2, km: 0, tourIds: [saturday.id, sunday.id] },
    ]);
  });

  it('is the latest one first', () => {
    const later = ['2026-08-01', '2026-08-02'].map((day) => ride(day, [BASEL, BASEL]));
    expect(idsOf(suggest([...AT_HOME, ...TRIP, ...later]))).toEqual([
      later.map(({ id }) => id),
      TRIP.map(({ id }) => id),
    ]);
  });

  it('is found where nothing was ridden before it, as it began at home', () => {
    expect(idsOf(suggest(TRIP))).toEqual([TRIP.map(({ id }) => id)]);
  });

  it('may have a day of rest, but not two of them, and not nothing else', () => {
    const [out, on, back] = TRIP;
    const [later, muchLater] = ['2026-06-07', '2026-06-08'].map((day) =>
      ride(day, [FREIBURG, HOME]),
    );
    expect(suggest([...AT_HOME, out, on, later])).toMatchObject([
      { dayCount: 4, tourIds: [out.id, on.id, later.id] },
    ]);
    expect(suggest([...AT_HOME, out, on, muchLater])).toMatchObject([
      { dayCount: 2, tourIds: [out.id, on.id] },
    ]);
    expect(suggest([...AT_HOME, out, { ...back, heatmapData: [COLMAR, HOME] }])).toEqual([]);
  });

  describe('with a first night not far from home', () => {
    const NEARBY = [50.1, 9.1];
    const legs = [
      ride('2026-06-03', [HOME, NEARBY]),
      ride('2026-06-04', [NEARBY, COLMAR]),
      ride('2026-06-05', [COLMAR, FREIBURG]),
    ];
    const lastDay = ride('2026-06-06', [FREIBURG, HOME]);

    it('begins on the day before', () => {
      expect(suggest([...AT_HOME, ...legs, lastDay])).toMatchObject([
        { startDate: '2026-06-03', dayCount: 4, km: 400 },
      ]);
      expect(idsOf(suggest([...AT_HOME, ...legs, lastDay], { today: '2026-06-06' }))).toEqual([
        [...legs, lastDay].map(({ id }) => id),
      ]);
    });

    it('begins on that day only if the ride led there, and just before', () => {
      const [, ...later] = legs;
      const startOf = (first, known) => suggest([...AT_HOME, first, ...later], known)[0].startDate;
      expect(startOf(ride('2026-06-02', [HOME, NEARBY]))).toBe('2026-06-04');
      expect(startOf(ride('2026-06-03', [HOME, [50.3, 9.1]]))).toBe('2026-06-04');
      expect(startOf(legs[0], { taken: [legs[0].id] })).toBe('2026-06-04');
      const [fromHome] = [{ ...later[0], heatmapData: [HOME, COLMAR] }];
      expect(suggest([...AT_HOME, round('2026-06-03'), fromHome, later[1]])[0].startDate).toBe(
        '2026-06-04',
      );
    });
  });

  it('has the ride on from lunch, but not the round before the start', () => {
    const lunch = ride('2026-06-04 14', [NEAR_HOME, COLMAR]);
    const morning = ride('2026-06-04 08', [HOME, NEAR_HOME]);
    const early = ride('2026-06-04 06', [HOME, HOME]);
    const [, on] = TRIP;
    expect(idsOf(suggest([...AT_HOME, early, morning, lunch, on]))).toEqual([
      [morning.id, lunch.id, on.id],
    ]);
  });

  it('is not rides from home, near home, on one day, or that do not go on from each other', () => {
    expect(suggest(AT_HOME)).toEqual([]);
    expect(
      suggest([
        ...AT_HOME,
        ride('2026-06-04', [HOME, NEAR_HOME]),
        ride('2026-06-05', [NEAR_HOME, HOME]),
      ]),
    ).toEqual([]);
    expect(
      suggest([
        ...AT_HOME,
        ride('2026-06-04 08', [HOME, COLMAR]),
        ride('2026-06-04 14', [COLMAR, HOME]),
      ]),
    ).toEqual([]);
    expect(
      suggest([
        ...AT_HOME,
        ride('2026-06-04', [HOME, COLMAR]),
        ride('2026-06-05', [FREIBURG, HOME]),
      ]),
    ).toEqual([]);
  });

  it('knows a new home once most rides around begin there', () => {
    const days = Array.from({ length: 90 }, (_, index) =>
      new Date(Date.UTC(2025, 0, 1 + index)).toISOString().slice(0, 10),
    );
    const moved = days.map((day, index) => (index < 50 ? round(day) : ride(day, [BASEL, BASEL])));
    expect(suggest(moved)).toEqual([]);
  });

  it('is asked about only once it is over', () => {
    const [out, on, back] = TRIP;
    const asked = (tours, today) => suggest([...AT_HOME, ...tours], { today }).length;
    expect(asked([out, on], '2026-06-05')).toBe(0);
    expect(asked([out, on], '2026-06-07')).toBe(0);
    expect(asked([out, on], '2026-06-08')).toBe(1);
    expect(asked([out, on, back], '2026-06-06')).toBe(1);
  });

  it('has no ride that is in a collection, or was said to be of no trip', () => {
    const [{ id }] = TRIP;
    expect(suggest(TRIP, { taken: [id] })).toEqual([]);
    expect(suggest(TRIP, { refused: [id] })).toEqual([]);
    expect(suggest(TRIP, { taken: ['other'], refused: ['another'] })).toHaveLength(1);
  });

  it('passes over a ride without a line or a date', () => {
    const [out, on] = TRIP;
    expect(suggest([])).toEqual([]);
    expect(suggest([out, { ...on, heatmapData: [] }])).toEqual([]);
    expect(suggest([out, { ...on, heatmapData: undefined }])).toEqual([]);
    expect(suggest([out, { ...on, createdAt: '' }])).toEqual([]);
  });

  it('never names a ride twice, or one that is taken', () => {
    const places = [HOME, NEAR_HOME, COLMAR, FREIBURG, BASEL];
    const anyRide = fc.record({
      day: fc.integer({ min: 1, max: 60 }),
      from: fc.constantFrom(...places),
      to: fc.constantFrom(...places),
      isTaken: fc.boolean(),
    });
    fc.assert(
      fc.property(fc.array(anyRide, { maxLength: 40 }), (rides) => {
        const tours = rides.map(({ day, from, to }, index) => ({
          ...{ id: String(index), name: '', distance: 1, heatmapData: [from, to] },
          createdAt: new Date(2026, 0, day, 12).toISOString(),
        }));
        const taken = tours.filter((_, index) => rides[index].isTaken).map(({ id }) => id);
        const found = suggest(tours, { taken });
        const ids = found.flatMap(({ tourIds }) => tourIds);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.filter((id) => taken.includes(id))).toEqual([]);
        for (const { tourIds, dayCount, km } of found) {
          expect(tourIds.length).toBeGreaterThan(1);
          expect(dayCount).toBeGreaterThan(1);
          expect(km).toBe(tourIds.length);
        }
      }),
    );
  });
});

describe('the rides that were no trip', () => {
  it('are those that any list names, each once', () => {
    expect(joinRefused(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
  });

  it('are as many as the API keeps, without the oldest', () => {
    const many = Array.from({ length: 500 }, (_, index) => `t${index}`);

    expect(joinRefused(many)).toEqual(many);
    expect(joinRefused(many, ['new'])).toEqual([...many.slice(1), 'new']);
  });
});

describe('the dates alone', () => {
  const mayHaveBeen = (days, known = {}) =>
    mayHaveBeenTrip({
      ...{ tours: days.map(round), taken: [], refused: [], today: TODAY },
      ...known,
    });

  it('leave room for a trip of the last weeks', () => {
    expect(mayHaveBeen(['2026-12-20', '2026-12-19'])).toBe(true);
    expect(mayHaveBeen(['2026-11-26', '2026-11-27'])).toBe(true);
    expect(mayHaveBeen(['2026-11-25', '2026-11-26'])).toBe(false);
    expect(mayHaveBeen(['2026-12-18', '2026-12-20'])).toBe(false);
    expect(mayHaveBeen([])).toBe(false);
  });

  it('leave none among rides that are settled', () => {
    const days = ['2026-12-19', '2026-12-20'];
    expect(mayHaveBeen(days, { taken: ['2026-12-19'] })).toBe(false);
    expect(mayHaveBeen(days, { refused: ['2026-12-20'] })).toBe(false);
  });
});
