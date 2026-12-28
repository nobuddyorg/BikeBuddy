import { describe, expect, it } from 'vitest';
import {
  answerOf,
  copyToOpen,
  daysWithoutPoints,
  isKeptOffline,
  isNear,
  joinUnsaved,
  summaryOfTrip,
  withKnownPoints,
} from '../src/lib/offlineTrip.js';
import { createDayRoutes } from '../src/lib/tripRoutes.js';
import { IDS, smallTrip } from './smallTrip.js';

const { RIDE_OUT, RIDE_HOME } = IDS;

// Three days that count: 4, 5 and 6 June 2027; the skipped one has no date.
describe('a trip that is kept for the road', () => {
  it.each([
    ['2027-05-27', false],
    ['2027-05-28', true],
    ['2027-06-05', true],
    ['2027-06-13', true],
    ['2027-06-14', false],
  ])('is, on %s: %s', (today, isKept) => {
    expect(isKeptOffline({ trip: smallTrip(), today })).toBe(isKept);
  });

  it('needs a date', () => {
    expect(
      isKeptOffline({
        trip: smallTrip({ startDate: undefined }),
        today: '2027-06-05',
      }),
    ).toBe(false);
  });

  it('is found by what the list says of it', () => {
    const listed = { startDate: '2027-06-04', dayCount: 1 };
    expect(isNear(listed, '2027-06-11')).toBe(true);
    expect(isNear(listed, '2027-06-12')).toBe(false);
  });
});

const stored = (changes = {}) => ({
  ...smallTrip(),
  id: 'trip',
  revision: 3,
  updatedAt: '2027-05-01T00:00:00.000Z',
  ...changes,
});

describe('a trip in the list', () => {
  it('has its days and rides counted', () => {
    const { days } = smallTrip();
    const trip = stored({
      days: [{ ...days[0], tourIds: ['a', 'b'] }, days[1], { ...days[3], tourIds: ['c'] }],
    });
    expect(summaryOfTrip({ collection: trip, dayRoutes: [], routes: [] })).toEqual({
      id: 'trip',
      kind: 'trip',
      name: 'To the Vosges',
      startDate: '2027-06-04',
      dayCount: 3,
      ridesByDay: [['a', 'b'], ['c']],
      places: ['Trier', 'Metz', 'Rest', 'Hotel Sonne', 'Beispielweg 1, Colmar'],
      tourCount: 3,
      tourIds: ['a', 'b', 'c'],
      updatedAt: '2027-05-01T00:00:00.000Z',
    });
  });

  it('has the photo just chosen or the one it is listed with, but only as long as it has rides', () => {
    const { days } = smallTrip();
    const ridden = [{ ...days[0], tourIds: ['a'] }, ...days.slice(1)];
    const coverOf = (changes, covers) =>
      summaryOfTrip({ collection: stored(changes), dayRoutes: [], routes: [] }, covers).coverUrl;
    const listed = { tourCount: 1, coverUrl: 'listed.jpg' };

    expect(coverOf({ days: ridden }, { photoUrl: 'chosen.jpg', listed })).toBe('chosen.jpg');
    expect(coverOf({ days: ridden }, { listed })).toBe('listed.jpg');
    expect(coverOf({}, { photoUrl: 'chosen.jpg', listed })).toBeUndefined();
  });

  it('has the picture of the rider’s own also without a ride, for which it is listed with no other', () => {
    const { days } = smallTrip();
    const summary = (covers, changes) =>
      summaryOfTrip({ collection: stored(changes), dayRoutes: [], routes: [] }, covers);
    const planned = { tourCount: 0, coverUrl: 'own.jpg' };

    expect(summary({ ownCoverUrl: 'new.jpg', photoUrl: 'p.jpg', listed: planned }).coverUrl).toBe(
      'new.jpg',
    );
    expect(summary({ listed: planned }).coverUrl).toBe('own.jpg');
    const ridden = { days: [{ ...days[0], tourIds: ['a'] }, ...days.slice(1)] };
    expect(summary({ listed: planned }, ridden).coverUrl).toBe('own.jpg');
    expect(summary({ listed: { tourCount: 0 } })).not.toHaveProperty('coverUrl');
    expect(summary(undefined, ridden)).not.toHaveProperty('coverUrl');
  });

  it('says only that it is archived', () => {
    const summary = (changes) =>
      summaryOfTrip({ collection: stored(changes), dayRoutes: [], routes: [] });

    expect(summary({ archived: true }).archived).toBe(true);
    expect(summary({ archived: false })).not.toHaveProperty('archived');
  });

  it('has no date of its own while the trip has none', () => {
    const trip = stored({ startDate: undefined });
    expect(summaryOfTrip({ collection: trip, dayRoutes: [], routes: [] })).not.toHaveProperty(
      'startDate',
    );
  });

  it('is as long as its days once each has a route, to a tenth of a kilometre', () => {
    const dayRoutes = [
      { dayId: RIDE_OUT, routeId: 'out' },
      { dayId: RIDE_HOME, routeId: 'home' },
    ];
    const out = { routeId: 'out', distanceKm: 200.1 };
    const home = { routeId: 'home', distanceKm: 90.2 };
    const summary = (...routes) => summaryOfTrip({ collection: stored(), dayRoutes, routes });

    expect(summary(out, home).distanceKm).toBe(290.3);
    expect(summary(home)).not.toHaveProperty('distanceKm');
    const resting = stored({
      days: [stored().days[1]],
      start: { name: 'x', lat: 1, lon: 1 },
    });
    resting.stays[0] = { ...resting.stays[0], lat: 1, lon: 1 };
    const none = summaryOfTrip({
      collection: resting,
      dayRoutes: [],
      routes: [],
    });
    expect(none).toMatchObject({ ridesByDay: [] });
    expect(none).not.toHaveProperty('distanceKm');
  });
});

const POINTS = [
  [48, 7],
  [48.1, 7.1],
];

describe('the copy of a trip', () => {
  const out = { routeId: 'out', distanceKm: 200, durationSeconds: 9000 };
  const home = { routeId: 'home', distanceKm: 90, durationSeconds: 5400 };
  const dayRoutes = [
    { dayId: RIDE_OUT, routeId: 'out' },
    { dayId: RIDE_HOME, routeId: 'home' },
  ];
  const answer = (...routes) => ({ collection: stored(), dayRoutes, routes });

  it('is read like an answer of the API, with every route that is known', () => {
    const before = createDayRoutes();
    before.learnTrip(stored(), answer(out, { ...home, points: POINTS }));
    const copied = answerOf(stored(), before.routesOf(stored()));
    expect(copied).toEqual(answer(out, { ...home, points: POINTS }));
  });

  it('leaves out a day whose route is still to be calculated', () => {
    const before = createDayRoutes();
    before.learnTrip(stored(), answer(home));
    const copied = answerOf(stored(), before.routesOf(stored()));
    expect(copied.dayRoutes).toEqual([{ dayId: RIDE_HOME, routeId: 'home' }]);
    expect(copied.routes).toEqual([home]);
  });

  it('keeps the points that an older copy had of the same route', () => {
    const other = [[0, 0]];
    const older = [
      { ...out, points: POINTS },
      { ...home, points: other },
    ];
    expect(withKnownPoints(answer(out, { ...home, points: POINTS }), older).routes).toEqual([
      { ...out, points: POINTS },
      { ...home, points: POINTS },
    ]);
    const [route] = withKnownPoints(answer(out), []).routes;
    expect(route).not.toHaveProperty('points');
  });

  it('names the days ahead that have only an outline', () => {
    expect(daysWithoutPoints(answer(out, home), '2027-06-04')).toEqual([RIDE_OUT, RIDE_HOME]);
    expect(daysWithoutPoints(answer(out, home), '2027-06-05')).toEqual([RIDE_HOME]);
    expect(daysWithoutPoints(answer(out, home), '2027-06-06')).toEqual([RIDE_HOME]);
    expect(daysWithoutPoints(answer(out, { ...home, points: POINTS }), '2027-06-04')).toEqual([
      RIDE_OUT,
    ]);
  });
});

describe('the trip that opens without a network', () => {
  const copy = (startDate, changes) => ({
    answer: { collection: stored({ startDate, ...changes }) },
  });
  const TODAY = '2027-06-05';
  const openedOf = (...copies) => copyToOpen(copies, TODAY).answer.collection.startDate;

  it('is the one that runs, from its first to its last day', () => {
    expect(openedOf(copy('2027-06-06'), copy('2027-06-03'), copy('2027-06-02'))).toBe('2027-06-03');
    expect(openedOf(copy('2027-06-06'), copy('2027-06-05'), copy('2027-06-02'))).toBe('2027-06-05');
  });

  it('else is the next, else the last', () => {
    expect(openedOf(copy('2027-06-08'), copy('2027-06-06'), copy('2027-06-01'))).toBe('2027-06-06');
    expect(openedOf(copy('2027-06-01'), copy('2027-05-30'))).toBe('2027-06-01');
  });

  it('may have skipped every day', () => {
    expect(openedOf(copy('2027-06-01', { days: [] }))).toBe('2027-06-01');
  });
});

describe('changes that several pages had not saved', () => {
  const save = (...operations) => ({
    saveId: operations[0],
    revision: 1,
    document: {},
    operations,
  });

  it('are one page after the other, and only the first save keeps its id', () => {
    expect(
      joinUnsaved([
        { sending: save('one'), open: ['two'] },
        { sending: save('three'), open: ['four'] },
        { sending: null, open: ['five'] },
      ]),
    ).toEqual({ sending: save('one'), open: ['two', 'three', 'four', 'five'] });
  });

  it('are left as they are for one page alone', () => {
    const unsaved = { sending: null, open: ['one'] };
    expect(joinUnsaved([unsaved])).toEqual(unsaved);
  });
});
