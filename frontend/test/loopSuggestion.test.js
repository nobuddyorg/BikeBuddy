import { describe, expect, it } from 'vitest';
import {
  goodLoops,
  hoursToTry,
  loopWishes,
  LOOP_HOURS,
  reachMinutes,
  takeLoop,
} from '../src/lib/loopSuggestion.js';
import { applyOperations } from '../src/lib/tripOperations.js';
import { DAY_IDS, TRIP_BODY } from './trips.js';

const HOTEL = { lat: 48, lon: 7 };
const KM = 1 / 111.195;
const KM_EAST = KM / Math.cos((48 * Math.PI) / 180);

/** So far from the hotel, clockwise from north. */
function away(bearing, km) {
  const angle = (bearing * Math.PI) / 180;
  const [north, east] = [km * Math.cos(angle), km * Math.sin(angle)];
  return [HOTEL.lat + north * KM, HOTEL.lon + east * KM_EAST];
}
const through = ([lat, lon]) => ({ lat, lon, through: true });
const everyDegree = Array.from({ length: 360 }, (_, bearing) => bearing);
const bearingsOf = (wishes) => wishes.map(({ bearing }) => bearing);

describe('a loop from the hotel', () => {
  it('can be asked for at three lengths', () => {
    expect(LOOP_HOURS).toEqual([2, 3, 5]);
    expect(LOOP_HOURS.map(reachMinutes)).toEqual([36, 54, 90]);
  });

  it('leads over a place on either side of each of three directions', () => {
    const ring = [330, 30, 90, 150, 210, 270].map((bearing) => away(bearing, 40));
    const [northWest, northEast, east, southEast, southWest, west] = ring.map(through);
    expect(loopWishes(ring, { name: 'Hotel', ...HOTEL })).toEqual([
      { bearing: 0, stops: [HOTEL, northWest, northEast, HOTEL] },
      { bearing: 120, stops: [HOTEL, east, southEast, HOTEL] },
      { bearing: 240, stops: [HOTEL, southWest, west, HOTEL] },
    ]);
  });

  it('goes as far as one gets, where the ring comes back near the hotel', () => {
    const ring = everyDegree.flatMap((bearing) => [away(bearing, 12), away(bearing, 40)]);
    ring.push(away(28, 47), away(41, 60));
    const [{ stops }] = loopWishes(ring, HOTEL);
    expect(stops[2]).toEqual(through(away(28, 47)));
  });

  it('takes a place some degrees beside its direction', () => {
    const ring = [338, 22].map((bearing) => away(bearing, 40));
    expect(bearingsOf(loopWishes(ring, HOTEL))).toEqual([0]);
  });

  it('is not asked for where there is no road in one of its directions', () => {
    const without = (from, to) =>
      everyDegree
        .filter((bearing) => bearing < from || bearing > to)
        .map((bearing) => away(bearing, 40));
    expect(bearingsOf(loopWishes([], HOTEL))).toEqual([]);
    expect(bearingsOf(loopWishes(without(21, 39), HOTEL))).toEqual([120, 240]);
    expect(bearingsOf(loopWishes(without(23, 39), HOTEL))).toEqual([0, 120, 240]);
    expect(bearingsOf(loopWishes(without(200, 220), HOTEL))).toEqual([0, 120]);
    expect(bearingsOf(loopWishes(without(100, 359), HOTEL))).toEqual([]);
  });
});

const SQUARE = [
  [48, 7],
  [48.1, 7],
  [48.1, 7.1],
  [48, 7.1],
  [48, 7],
];
const THERE_AND_BACK = [
  [48, 7],
  [48.1, 7],
  [48, 7],
];
/** There and back, and then round a square to the south: a hair over half of it is the first part. */
const HALF_TWICE = [...THERE_AND_BACK, [48, 7.069], [47.955, 7.069], [47.955, 7], [48, 7]];
/** The same with a smaller square. */
const MORE_THAN_HALF_TWICE = [...THERE_AND_BACK, [48, 7.06], [47.955, 7.06], [47.955, 7], [48, 7]];
const HOUR = 3600;

const found = (name, route = {}) => ({
  bearing: 0,
  stops: [name],
  route: { points: SQUARE, distanceKm: 100, durationSeconds: 3 * HOUR, hasFerry: false, ...route },
});
const namesOf = (routes, wish) =>
  goodLoops(routes, { hours: 3, ridden: [], ...wish }).map(({ stops }) => stops[0]);

describe('the loops worth offering', () => {
  it('say how much is ridden twice and how much was before', () => {
    const loop = found('round');
    expect(goodLoops([loop], { hours: 3, ridden: [] })).toEqual([
      { ...loop, twiceShare: expect.closeTo(0, 2), riddenShare: 0 },
    ]);
    const [known] = goodLoops([loop], { hours: 3, ridden: [SQUARE] });
    expect(known.riddenShare).toBe(1);
  });

  it('are as long as wished, give or take a fifth', () => {
    const lasting = [2.39, 2.4, 3.6, 3.61].map((hours) =>
      found(`${hours}`, { durationSeconds: hours * HOUR }),
    );
    expect(namesOf(lasting)).toEqual(['2.4', '3.6']);
    expect(namesOf([found('five', { durationSeconds: 5 * HOUR })], { hours: 5 })).toEqual(['five']);
  });

  it('take no ferry and are not mostly there and back', () => {
    const routes = [
      found('ferry', { hasFerry: true }),
      found('back', { points: THERE_AND_BACK }),
      found('half back', { points: HALF_TWICE }),
      found('more than half back', { points: MORE_THAN_HALF_TWICE }),
    ];
    expect(namesOf(routes)).toEqual(['half back']);
    expect(goodLoops(routes, { hours: 3, ridden: [] })[0].twiceShare).toBeCloseTo(0.503, 2);
  });

  it('come with the least there and back first, then with the least known', () => {
    const otherSquare = SQUARE.map(([lat, lon]) => [lat, lon - 0.2]);
    const routes = [
      found('partly back', { points: HALF_TWICE }),
      found('known'),
      found('new', { points: otherSquare }),
    ];
    expect(namesOf(routes, { ridden: [SQUARE] })).toEqual(['new', 'known', 'partly back']);
  });

  it('count a little there and back as none, so that a new road can decide', () => {
    // 1.6 of 38 km twice.
    const withSpur = [[48, 6.99], ...SQUARE, [48, 6.99]].map(([lat, lon]) => [lat, lon - 0.2]);
    const routes = [found('known'), found('new with a spur', { points: withSpur })];
    expect(namesOf(routes, { ridden: [SQUARE] })).toEqual(['new with a spur', 'known']);
  });
});

describe('where there is no loop', () => {
  it('the longer one is worth a try, then the shorter one, and then none', () => {
    expect(hoursToTry([2])).toBe(3);
    expect(hoursToTry([3])).toBe(5);
    expect(hoursToTry([5])).toBe(3);
    expect(hoursToTry([3, 5])).toBe(2);
    expect(hoursToTry([5, 2])).toBe(3);
    expect(hoursToTry([2, 3, 5])).toBeUndefined();
  });
});

describe('a loop that is taken', () => {
  const STOPS = [HOTEL, through([48.3, 6.9]), through([48.3, 7.2]), HOTEL];
  const newId = () => {
    let count = 0;
    return () => `new-${(count += 1)}`;
  };
  const taken = (trip) => takeLoop(trip, { dayId: DAY_IDS.d3, stops: STOPS, newId: newId() });
  const dayAfter = (trip) =>
    applyOperations(trip, [taken(trip)]).document.days.find(({ id }) => id === DAY_IDS.d3);

  it('leads the day of rest over its places, on the roads it was found on', () => {
    const [rest] = TRIP_BODY.days.filter(({ id }) => id === DAY_IDS.d3);
    expect(dayAfter(TRIP_BODY)).toEqual({
      ...rest,
      stops: [
        { id: 'new-1', name: '', lat: 48.3, lon: 6.9, through: true },
        { id: 'new-2', name: '', lat: 48.3, lon: 7.2, through: true },
      ],
      motorwayKm: 0,
      curvy: false,
    });
  });

  it('leaves the plan B of the day alone', () => {
    const planB = { stops: [{ id: 'b', name: 'Museum', lat: 48.1, lon: 7.3 }] };
    const days = TRIP_BODY.days.map((day) => (day.id === DAY_IDS.d3 ? { ...day, planB } : day));
    expect(dayAfter({ ...TRIP_BODY, days }).planB).toEqual(planB);
  });

  it('is refused once the day is gone', () => {
    const days = TRIP_BODY.days.filter(({ id }) => id !== DAY_IDS.d3);
    expect(taken({ ...TRIP_BODY, days })).toEqual({ refused: 'gone' });
  });
});
