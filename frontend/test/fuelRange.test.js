import { beforeEach, describe, expect, it } from 'vitest';
import { fuelEnds, lastingDays } from '../src/lib/fuelRange.js';
import { idAt } from './smallTrip.js';

// Due north from the equator: a degree is about 111 kilometres of line, and 100 of road here.
const HOME = { name: 'Home', lat: 0, lon: 0 };
const [FIRST, SECOND, THIRD] = [1, 2, 3].map(idAt);
const HOTEL = idAt(5);

const stopAt = (number, changes) => ({
  id: idAt(10 + number),
  name: '',
  lat: 0,
  lon: 0,
  ...changes,
});
const day = (id, lat, changes = {}) => ({
  ...{ id, title: '', note: '', stops: [] },
  end: { kind: 'place', name: '', lat, lon: 0 },
  ...changes,
});
const tripOf = (days, changes = {}) => ({
  ...{ start: HOME, stays: [], ideas: [], defaults: { fuelRangeKm: 200 }, days },
  ...changes,
});

/** Straight on for as many kilometres of road, over stops at these. */
const road = (distanceKm, stopKms = []) => {
  const kms = [0, ...stopKms, distanceKm];
  const points = kms.map((km) => [km / 100, 0]);
  return {
    route: {
      ...{ distanceKm, points, outline: [points[0], points.at(-1)] },
      durationSeconds: distanceKm * 60,
      checkpoints: kms.map((km, pointIndex) => ({ pointIndex, km, seconds: km * 60 })),
    },
  };
};

const kmsOf = (trip, routes) =>
  [...fuelEnds(trip, new Map(routes))].map(([dayId, { km }]) => [dayId, km]);

describe('the range of the tank', () => {
  it('ends nowhere as long as nobody has said how far it is', () => {
    const trip = tripOf([day(FIRST, 9)], { defaults: {} });
    const routes = new Map([[FIRST, road(900)]]);

    expect(fuelEnds(trip, routes)).toEqual(new Map());
    expect(lastingDays(trip, routes)).toEqual(new Set());
  });

  it('ends with a reserve of 15 % left, and a station is looked for 8 kilometres before', () => {
    const { dayId, km, place, askKm } = fuelEnds(
      tripOf([day(FIRST, 3)]),
      new Map([[FIRST, road(300)]]),
    ).get(FIRST);

    expect([dayId, km, askKm]).toEqual([FIRST, 170, 162]);
    expect(place.lat).toBeCloseTo(1.7, 6);
    expect(place.lon).toBe(0);
  });

  it('is found on the outline of a day nobody has opened', () => {
    const known = road(300);
    delete known.route.points;

    const { place } = fuelEnds(tripOf([day(FIRST, 3)]), new Map([[FIRST, known]])).get(FIRST);

    expect(place.lat).toBeCloseTo(1.7, 6);
  });

  it('lasts for a day that is exactly as long', () => {
    const [trip, routes] = [tripOf([day(FIRST, 1.7)]), new Map([[FIRST, road(170)]])];

    expect(fuelEnds(trip, routes).size).toBe(0);
    expect(lastingDays(trip, routes)).toEqual(new Set([FIRST]));
  });

  it('is asked about no earlier than the day begins', () => {
    const trip = tripOf([day(FIRST, 1.65), day(SECOND, 3)]);
    const routes = new Map([
      [FIRST, road(165)],
      [SECOND, road(135)],
    ]);

    expect(fuelEnds(trip, routes).get(SECOND)).toMatchObject({ km: 5, askKm: 0 });
  });
});

describe('the count', () => {
  /** A ride, a day of rest at the hotel, a skipped one, and on. */
  const overARest = () =>
    tripOf(
      [
        { ...day(FIRST, 1), end: { kind: 'stay', stayId: HOTEL } },
        { ...day(SECOND, 1), end: { kind: 'stay', stayId: HOTEL } },
        { ...day(idAt(4), 5), skipped: true },
        day(THIRD, 2),
      ],
      { stays: [{ id: HOTEL, name: 'Hotel', lat: 1, lon: 0 }] },
    );

  it('goes on over nights, a day of rest and a skipped one', () => {
    const routes = [
      [FIRST, road(100)],
      [THIRD, road(100)],
    ];

    expect(kmsOf(overARest(), routes)).toEqual([[THIRD, 70]]);
    expect(lastingDays(overARest(), new Map(routes))).toEqual(new Set([FIRST]));
  });

  it('starts anew at each stop with a full tank', () => {
    const stops = [stopAt(1), stopAt(2, { filledUp: true }), stopAt(3, { filledUp: true })];
    const trip = tripOf([day(FIRST, 4, { stops }), day(SECOND, 5)]);
    const routes = [
      [FIRST, road(400, [50, 150, 300])],
      [SECOND, road(100)],
    ];

    expect(kmsOf(trip, routes)).toEqual([[SECOND, 70]]);
  });

  it('is not touched by any other stop', () => {
    const trip = tripOf([day(FIRST, 3, { stops: [stopAt(1)] })]);

    expect(kmsOf(trip, [[FIRST, road(300, [100])]])).toEqual([[FIRST, 170]]);
  });

  it('says only the first end on a day', () => {
    const stops = [stopAt(1, { filledUp: true })];
    const trip = tripOf([day(FIRST, 5, { stops })]);

    expect(kmsOf(trip, [[FIRST, road(500, [200])]])).toEqual([[FIRST, 170]]);
  });

  it('begins again on the day after an end only with a full tank', () => {
    const days = [
      day(FIRST, 2),
      day(SECOND, 4),
      day(THIRD, 6, { stops: [stopAt(1, { filledUp: true })] }),
    ];
    const routes = [
      [FIRST, road(200)],
      [SECOND, road(200)],
      [THIRD, road(200, [10])],
    ];

    expect(kmsOf(tripOf(days), routes)).toEqual([
      [FIRST, 170],
      [THIRD, 180],
    ]);
    expect(lastingDays(tripOf(days), new Map(routes))).toEqual(new Set());
  });

  it.each([
    ['no day', [], false],
    ['the day before the full tank', [FIRST], false],
    ['the day of the full tank', [SECOND], true],
    ['the day it ends', [THIRD], true],
  ])('says whether it counts a ferry, with one on %s', (_title, ferryDays, isCounted) => {
    const stops = [stopAt(1, { filledUp: true })];
    const days = [day(FIRST, 1), day(SECOND, 2, { stops }), day(THIRD, 3)];
    const routes = new Map([
      [FIRST, road(100)],
      [SECOND, road(100, [10])],
      [THIRD, road(100)],
    ]);
    for (const id of ferryDays) routes.get(id).route.hasFerry = true;

    expect(fuelEnds(tripOf(days), routes).get(THIRD).countsFerry).toBe(isCounted);
  });

  it.each([true, false])('counts a ferry (%s) of days before without a full tank', (hasFerry) => {
    const routes = new Map([FIRST, SECOND, THIRD].map((id) => [id, road(60)]));
    routes.get(FIRST).route.hasFerry = hasFerry;
    const trip = tripOf([day(FIRST, 1), day(SECOND, 2), day(THIRD, 3)]);

    expect(fuelEnds(trip, routes).get(THIRD).countsFerry).toBe(hasFerry);
  });

  describe('of a day whose route is not known', () => {
    let trip;
    beforeEach(() => {
      const stops = [stopAt(1, { filledUp: true })];
      trip = tripOf([day(FIRST, 1), day(SECOND, 3), day(THIRD, 4, { stops })]);
    });

    it.each([
      ['is missing', []],
      ['is still calculated', [[FIRST, { routeId: '' }]]],
    ])('ends where it %s', (_title, unknown) => {
      const routes = [...unknown, [SECOND, road(200)]];

      expect(kmsOf(trip, routes)).toEqual([]);
      expect(lastingDays(trip, new Map(routes))).toEqual(new Set());
    });

    it('goes on from the next full tank, which says nothing of the way before it', () => {
      const routes = [
        [SECOND, road(200)],
        [THIRD, road(100, [50])],
      ];

      expect(kmsOf(trip, routes)).toEqual([]);
      expect(lastingDays(trip, new Map(routes))).toEqual(new Set());
    });
  });
});
