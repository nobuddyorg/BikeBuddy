import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { daySchedule, kmAt, pointAtKm } from '../src/lib/daySchedule.js';
import { DAY_ROUTE } from './trips.js';

/** A route with a place after each of these minutes of riding, at 60 km/h. */
const placesAt = (...minutes) =>
  [0, ...minutes].map((minute, index) => ({ pointIndex: index, km: minute, seconds: minute * 60 }));
const day = (minutes, changes = {}) =>
  daySchedule({
    ...{ checkpoints: placesAt(...minutes), departMinute: 540, breakMinutes: 20 },
    visits: minutes.slice(1).map(() => 0),
    ...changes,
  });
const timesOf = ({ parts }, kind) =>
  parts.filter((part) => part.kind === kind).map((part) => [part.fromMinute, part.toMinute]);
const clock = (hours, minutes) => hours * 60 + minutes;

describe('a day in time', () => {
  it('of five hours has two pauses', () => {
    const schedule = day([300]);

    expect(timesOf(schedule, 'pause')).toEqual([
      [clock(11, 0), clock(11, 20)],
      [clock(13, 20), clock(13, 40)],
    ]);
    expect(schedule.arrivals).toEqual([540, clock(14, 40)]);
  });

  it('of two hours has none: it ends just then', () => {
    expect(day([120])).toEqual({
      parts: [{ kind: 'ride', fromMinute: 540, toMinute: 660, fromKm: 0, toKm: 120 }],
      arrivals: [540, clock(11, 0)],
    });
    expect(timesOf(day([121]), 'pause')).toHaveLength(1);
  });

  it('counts anew after a visit', () => {
    const schedule = day([100, 240], { visits: [30] });

    expect(timesOf(schedule, 'visit')).toEqual([[clock(10, 40), clock(11, 10)]]);
    expect(timesOf(schedule, 'pause')).toEqual([[clock(13, 10), clock(13, 30)]]);
    expect(schedule.arrivals).toEqual([540, clock(10, 40), clock(13, 50)]);
  });

  it('counts a visit of a quarter of an hour as a pause, and none shorter', () => {
    const pauses = (visit) => timesOf(day([120, 180], { visits: [visit] }), 'pause');

    expect(pauses(15)).toEqual([]);
    expect(pauses(14)).toEqual([[clock(11, 14), clock(11, 34)]]);
    expect(pauses(0)).toEqual([[clock(11, 0), clock(11, 20)]]);
  });

  it('adds up the riding between places', () => {
    const schedule = day([50, 100, 150]);

    expect(schedule.parts).toEqual([
      { kind: 'ride', fromMinute: 540, toMinute: 590, fromKm: 0, toKm: 50 },
      { kind: 'ride', fromMinute: 590, toMinute: 640, fromKm: 50, toKm: 100 },
      { kind: 'ride', fromMinute: 640, toMinute: 660, fromKm: 100, toKm: 120 },
      { kind: 'pause', fromMinute: 660, toMinute: 680, fromKm: 120, toKm: 120 },
      { kind: 'ride', fromMinute: 680, toMinute: 710, fromKm: 120, toKm: 150 },
    ]);
    expect(schedule.arrivals).toEqual([540, 590, 640, 710]);
  });

  it('goes on counting from the last pause at the next place', () => {
    expect(timesOf(day([180, 300]), 'pause')).toEqual([
      [clock(11, 0), clock(11, 20)],
      [clock(13, 20), clock(13, 40)],
    ]);
  });

  it('has no pause for who wants none, and no part that takes no time', () => {
    expect(day([300], { breakMinutes: 0 }).parts).toHaveLength(1);
    expect(day([60, 60, 90]).parts).toHaveLength(2);
  });

  it('of the example', () => {
    const { checkpoints } = DAY_ROUTE;

    expect(daySchedule({ checkpoints, visits: [30], departMinute: 540, breakMinutes: 20 })).toEqual(
      {
        parts: [
          { kind: 'ride', fromMinute: 540, toMinute: 630, fromKm: 0, toKm: 92.1 },
          { kind: 'visit', fromMinute: 630, toMinute: 660, fromKm: 92.1, toKm: 92.1 },
          { kind: 'ride', fromMinute: 660, toMinute: 720, fromKm: 92.1, toKm: 152.4 },
        ],
        arrivals: [540, 630, 720],
      },
    );
  });

  it('counts in seconds and answers in minutes', () => {
    const checkpoints = [0, 40, 80, 120].map((seconds) => ({ pointIndex: 0, km: 0, seconds }));

    expect(day([], { checkpoints, visits: [0, 0] }).arrivals).toEqual([540, 541, 541, 542]);
  });

  it('never loses a minute, and ends after riding, visits and pauses', () => {
    const minutes = fc.array(fc.integer({ min: 0, max: 200 }), { minLength: 1, maxLength: 9 });
    fc.assert(
      fc.property(minutes, fc.integer({ min: 0, max: 60 }), (legs, visit) => {
        const places = legs.map((_, index) => legs.slice(0, index + 1).reduce((a, b) => a + b));
        const visits = legs.slice(1).map(() => visit);
        const { parts, arrivals } = day(places, { visits });
        const spent = (kind) =>
          timesOf({ parts }, kind).reduce((sum, [from, to]) => sum + to - from, 0);

        expect(arrivals.at(-1)).toBe(540 + spent('ride') + spent('visit') + spent('pause'));
        expect(spent('ride')).toBe(places.at(-1));
        expect(spent('visit')).toBe(visit * visits.length);
        parts.slice(1).forEach((part, index) => {
          expect(part.fromMinute).toBe(parts[index].toMinute);
          expect(part.fromKm).toBe(parts[index].toKm);
        });
      }),
    );
  });
});

describe('where the rider is', () => {
  const schedule = day([300]);

  it.each([
    [0, 0],
    [540, 0],
    [600, 60],
    [660, 120],
    [670, 120],
    [680, 120],
    [681, 121],
    [2000, 300],
  ])('at minute %i: at kilometre %i', (minute, km) => {
    expect(kmAt(schedule, minute)).toBeCloseTo(km);
  });

  it('is the end of a last way that takes less than a minute', () => {
    const checkpoints = [
      { pointIndex: 0, km: 0, seconds: 0 },
      { pointIndex: 1, km: 60, seconds: 3600 },
      { pointIndex: 2, km: 61, seconds: 3610 },
    ];
    const short = daySchedule({ checkpoints, visits: [0], departMinute: 540, breakMinutes: 20 });

    expect(kmAt(short, 600)).toBe(61);
  });

  it('is the start on a day without a way', () => {
    expect(kmAt({ parts: [] }, 600)).toBe(0);
  });
});

describe('a place on the line', () => {
  // 111 km a degree north; the road is twice as long as the line in its second half.
  const route = {
    points: [
      [48, 8],
      [49, 8],
      [49, 8],
      [50, 8],
      [51, 8],
    ],
    checkpoints: [
      { pointIndex: 0, km: 0, seconds: 0 },
      { pointIndex: 1, km: 100, seconds: 1 },
      { pointIndex: 4, km: 500, seconds: 2 },
    ],
  };

  it.each([
    [-1, 48],
    [0, 48],
    [25, 48.25],
    [100, 49],
    [200, 49.5],
    [300, 50],
    [400, 50.5],
    [500, 51],
    [501, 51],
  ])('at kilometre %i', (km, lat) => {
    const [north, east] = pointAtKm(route, km);

    expect(north).toBeCloseTo(lat);
    expect(east).toBe(8);
  });

  it('is told in both directions', () => {
    const slanted = {
      ...route,
      points: [
        [48, 8],
        [47, 10],
      ],
      checkpoints: placesAt(100),
    };
    const [lat, lon] = pointAtKm(slanted, 25);

    expect([lat, lon].map((value) => Number(value.toFixed(3)))).toEqual([47.75, 8.5]);
  });

  it('is the end where the line has no length between two places', () => {
    const still = {
      points: [
        [48, 8],
        [48, 8],
      ],
      checkpoints: placesAt(100),
    };

    expect(pointAtKm(still, 50)).toEqual([48, 8]);
  });
});
