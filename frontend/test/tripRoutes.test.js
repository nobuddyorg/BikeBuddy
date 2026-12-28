import { describe, expect, it } from 'vitest';
import { createDayRoutes, missingRoutes, routeWishes } from '../src/lib/tripRoutes.js';
import { IDS, smallTrip } from './smallTrip.js';

const { RIDE_OUT, RIDE_HOME, LINE } = IDS;

const wishAfter = (change, dayId = RIDE_OUT) => {
  const trip = structuredClone(smallTrip());
  change(trip);
  return routeWishes(trip).get(dayId);
};
const unchangedWish = () => wishAfter(() => {});

describe('what shapes the route of a day', () => {
  it('is said of each day with a route, of a line by its id', () => {
    expect([...routeWishes(smallTrip()).keys()]).toEqual([RIDE_OUT, RIDE_HOME]);
    expect(wishAfter(() => {}, RIDE_HOME)).toBe(LINE);
  });

  it('is said of a loop as well, and of no day without an end', () => {
    const [, rest] = smallTrip().days;
    const wishesWith = (changes) =>
      routeWishes(smallTrip({ days: smallTrip().days.with(1, { ...rest, ...changes }) }));

    expect(wishesWith({ stops: [{ lat: 48, lon: 7 }] }).has(rest.id)).toBe(true);
    expect(wishesWith({ end: { kind: 'open' } }).has(rest.id)).toBe(false);
  });

  it.each([
    ['the start', (trip) => Object.assign(trip.start, { lat: 50 })],
    ['a stop', ({ days }) => Object.assign(days[0].stops[0], { lon: 6 })],
    ['the hotel', ({ stays }) => Object.assign(stays[0], { lat: 48 })],
    ['the motorway of the trip', ({ defaults }) => Object.assign(defaults, { motorwayKm: 20 })],
    ['the motorway of the day', ({ days }) => Object.assign(days[0], { motorwayKm: 5 })],
    ['where the motorway is', ({ days }) => Object.assign(days[0], { motorwayAt: 'end' })],
    ['curves', ({ defaults }) => Object.assign(defaults, { curvy: false })],
    ['tolls the trip avoids', ({ defaults }) => Object.assign(defaults, { avoidTolls: true })],
    ['ferries the day avoids', ({ days }) => Object.assign(days[0], { avoidFerries: true })],
    ['a transfer', ({ days }) => Object.assign(days[0], { transfer: true })],
    ['a closed road', ({ days }) => Object.assign(days[0].avoid[0], { lat: 48.6 })],
  ])('changes with %s', (_what, change) => {
    expect(wishAfter(change)).not.toBe(unchangedWish());
  });

  it('is the same with other words, times and dates', () => {
    const same = wishAfter((trip) => {
      Object.assign(trip, { name: 'Alps', startDate: '2028-01-01' });
      Object.assign(trip.days[0], { title: 'Away', note: '', departMinute: 400 });
      Object.assign(trip.days[0].stops[0], { name: 'Elsewhere', visitMinutes: 5 });
      Object.assign(trip.stays[0], { name: 'Inn', status: 'idea' });
    });

    expect(same).toBe(unchangedWish());
  });
});

describe('the routes that are known', () => {
  const answer = {
    dayRoutes: [
      { dayId: RIDE_OUT, routeId: 'out' },
      { dayId: RIDE_HOME, routeId: 'home' },
      { dayId: 'a day that is gone', routeId: 'gone' },
    ],
    routes: [{ routeId: 'home', distanceKm: 90, durationSeconds: 5400 }],
  };
  const learnt = () => {
    const known = createDayRoutes();
    known.learnTrip(smallTrip(), answer);
    return known;
  };

  it('are given by day, a missing one by its id', () => {
    expect(learnt().routesOf(smallTrip())).toEqual(
      new Map([
        [RIDE_OUT, { routeId: 'out', route: undefined }],
        [RIDE_HOME, { routeId: 'home', route: answer.routes[0] }],
      ]),
    );
  });

  it('have no id for a day that asks for another route than the one answered', () => {
    const known = learnt();
    const other = smallTrip({ defaults: { ...smallTrip().defaults, curvy: false } });

    expect(known.routesOf(other).get(RIDE_OUT)).toEqual({ routeId: '', route: undefined });

    known.learnTrip(other, { dayRoutes: [{ dayId: RIDE_OUT, routeId: 'straight' }] });
    expect(known.routesOf(other).get(RIDE_OUT).routeId).toBe('straight');
    expect(known.routesOf(smallTrip()).get(RIDE_OUT).routeId).toBe('out');
  });

  it('keep the points of a route when only its summary comes again', () => {
    const known = learnt();
    known.learnRoute({ routeId: 'home', distanceKm: 91, durationSeconds: 5400, points: [[1, 2]] });

    known.learnTrip(smallTrip(), answer);

    expect(known.routesOf(smallTrip()).get(RIDE_HOME).route).toEqual({
      routeId: 'home',
      distanceKm: 90,
      durationSeconds: 5400,
      points: [[1, 2]],
    });
  });
});

describe('what the API is asked for', () => {
  const [bare, whole] = [{ routeId: 'r' }, { routeId: 'r', points: [] }];
  const missing = (dayRoute, selectedDayId = '') =>
    missingRoutes(new Map([['day', dayRoute]]), { selectedDayId });

  it('is each route that is not known, once its change is saved', () => {
    expect(missing({ routeId: 'r' })).toEqual([{ dayId: 'day', routeId: 'r' }]);
    expect(missing({ routeId: '' })).toEqual([]);
    expect(missing({ routeId: 'r', route: bare })).toEqual([]);
  });

  it('is the points of the selected day as well', () => {
    expect(missing({ routeId: 'r', route: bare }, 'day')).toEqual([{ dayId: 'day', routeId: 'r' }]);
    expect(missing({ routeId: 'r', route: bare }, 'other')).toEqual([]);
    expect(missing({ routeId: 'r', route: whole }, 'day')).toEqual([]);
    expect(missing({ routeId: '', route: bare }, 'day')).toEqual([]);
  });
});
