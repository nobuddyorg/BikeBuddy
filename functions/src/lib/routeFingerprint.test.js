'use strict';

const { createHash } = require('node:crypto');
const { dayRoutesOf, fingerprintOf, lineFingerprint } = require('./routeFingerprint');
const {
  TRIP_BODY,
  TRIP_DAYS,
  TRIP_LINE_ID,
  DAY_IDS,
  fullTripBody,
} = require('../../test/fixtures/trips');

const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const [{ wish }] = TRIP_DAYS;

describe('fingerprintOf', () => {
  // Written out, because every stored route is lost to its day once this changes unnoticed.
  it('hashes the rules, the places, the motorway, the kind of road and what is avoided', () => {
    const day = {
      wish: {
        ...wish,
        curvy: true,
        avoid: [
          { lat: 49.5, lon: 8.4 },
          { lat: 49.5, lon: 8.1 },
          { lat: 9.5, lon: 9 },
        ],
      },
    };

    expect(fingerprintOf(day)).toBe(
      sha256(
        '[1,[[50.1109,8.6821],[49.4618,8.1724],[49.037,7.946]],20,"start",true,false,' +
          '[[9.5,9],[49.5,8.1],[49.5,8.4]]]',
      ),
    );
  });

  it('adds tolls and ferries only where they are avoided, so that older routes are still found', () => {
    const avoided = [
      {},
      { avoidTolls: true },
      { avoidFerries: true },
      { avoidTolls: true, avoidFerries: true },
    ];
    const places = '[[50.1109,8.6821],[49.4618,8.1724],[49.037,7.946]]';

    expect(avoided.map((changes) => fingerprintOf({ wish: { ...wish, ...changes } }))).toEqual(
      ['', ',"noTolls"', ',"noFerries"', ',"noTolls","noFerries"'].map((added) =>
        sha256(`[1,${places},20,"start",false,false,[]${added}]`),
      ),
    );
  });

  it('tells a line by its id alone', () => {
    expect(lineFingerprint(TRIP_LINE_ID)).toBe(sha256(`["line","${TRIP_LINE_ID}"]`));
    expect(fingerprintOf({ lineId: TRIP_LINE_ID })).toBe(lineFingerprint(TRIP_LINE_ID));
  });

  it.each([
    ['a place', { places: wish.places.toReversed() }],
    ['the motorway', { motorwayKm: 21 }],
    ['where the motorway is', { motorwayAt: 'both' }],
    ['the winding road', { curvy: true }],
    ['the transfer', { transfer: true }],
    ['a closed point', { avoid: [{ lat: 49.5, lon: 8 }] }],
  ])('is another one with another choice of %s', (_title, change) => {
    expect(fingerprintOf({ wish: { ...wish, ...change } })).not.toBe(fingerprintOf({ wish }));
  });
});

describe('dayRoutesOf', () => {
  it('names the route of every day that has one, in order', () => {
    const { d1, d2, d4, d5, d6 } = DAY_IDS;

    const dayRoutes = dayRoutesOf(TRIP_BODY);

    expect(dayRoutes.map(({ dayId }) => dayId)).toEqual([d1, d2, d4, d5, d6]);
    expect(dayRoutes[0].routeId).toBe(fingerprintOf(TRIP_DAYS[0]));
    expect(new Set(dayRoutes.map(({ routeId }) => routeId)).size).toBe(5);
  });

  it('keeps the routes when only texts and dates change, or a day of rest is put in', () => {
    const { d1, d2 } = DAY_IDS;
    const routesOf = (trip) => dayRoutesOf(trip).map(({ routeId }) => routeId);
    const [first, second, ...others] = TRIP_BODY.days;
    const rest = { ...TRIP_BODY.days[2], id: TRIP_LINE_ID, end: first.end };
    const changed = {
      ...TRIP_BODY,
      name: 'Renamed',
      startDate: '2028-06-03',
      stays: TRIP_BODY.stays.map((stay) => ({ ...stay, name: 'Renamed', note: 'New' })),
      days: [{ ...first, title: 'Out', departMinute: 400 }, rest, second, ...others],
    };

    expect([d1, d2]).toEqual([first.id, second.id]);
    expect(routesOf(changed)).toEqual(routesOf(TRIP_BODY));
  });

  it('names 28 different routes for four weeks of riding', () => {
    const ids = dayRoutesOf(fullTripBody()).map(({ routeId }) => routeId);

    expect(new Set(ids).size).toBe(28);
  });
});
