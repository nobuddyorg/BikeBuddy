import { beforeEach, describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { distanceKm } from '../src/lib/earthDistance.js';
import { daySchedule } from '../src/lib/daySchedule.js';
import { forecastFrom, reachOf } from '../src/lib/forecastReach.js';
import { minuteAtKm, positionsOn, stepsOf } from '../src/lib/wayInTime.js';
import { straightRoute } from './weather.setup.js';

let route;
beforeEach(() => {
  route = straightRoute([
    { lat: 48, lon: 7 },
    { lat: 48.5, lon: 7 },
    { lat: 49, lon: 7 },
  ]);
});
const scheduleOf = ({ checkpoints }, day = {}) =>
  daySchedule({ checkpoints, visits: [30], departMinute: 540, breakMinutes: 20, ...day });

describe('what can be said of a day', () => {
  const today = '2027-06-01';

  it.each([
    ['2027-05-31', 'past'],
    ['2027-06-01', 'near'],
    ['2027-06-08', 'near'],
    ['2027-06-09', 'trend'],
    ['2027-06-16', 'trend'],
    ['2027-06-17', 'far'],
  ])('on %s is %s', (date, reach) => {
    expect(reachOf({ date, today })).toBe(reach);
  });

  it('begins fifteen days before', () => {
    expect(forecastFrom('2027-06-17')).toBe('2027-06-02');
    expect(reachOf({ date: '2027-06-17', today: forecastFrom('2027-06-17') })).toBe('trend');
  });

  it('does not depend on a change to summer time', () => {
    expect(reachOf({ date: '2027-04-04', today: '2027-03-27' })).toBe('trend');
    expect(reachOf({ date: '2027-04-03', today: '2027-03-27' })).toBe('near');
  });
});

describe('the steps of a day', () => {
  it('are cut at each full quarter of an hour', () => {
    const steps = stepsOf({ route, schedule: scheduleOf(route, { departMinute: 550 }) });

    expect(steps.slice(0, 3).map(({ fromMinute, toMinute }) => [fromMinute, toMinute])).toEqual([
      [550, 555],
      [555, 570],
      [570, 585],
    ]);
    expect(steps[0]).toMatchObject({ fromKm: 0, place: { lat: 48, lon: 7 } });
    expect(steps.at(-1).toKm).toBeCloseTo(route.distanceKm);
  });

  it('leave out what is over', () => {
    const since = (sinceMinute) =>
      stepsOf({ route, schedule: scheduleOf(route), sinceMinute }).map(
        ({ fromMinute }) => fromMinute,
      );

    expect(since(569)[0]).toBe(555);
    expect(since(570)[0]).toBe(570);
    expect(since(1440)).toEqual([]);
  });

  it('may be longer', () => {
    const steps = stepsOf({ route, schedule: scheduleOf(route), stepMinutes: 60 });

    expect(steps.map(({ fromMinute }) => fromMinute)).toEqual([540, 600, 660, 720]);
  });

  it('are none without a ride', () => {
    expect(stepsOf({ route, schedule: { parts: [] } })).toEqual([]);
  });

  it('cover the day without a gap, each with the place on the line', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1439 }),
        fc.integer({ min: 0, max: 240 }),
        fc.integer({ min: 0, max: 90 }),
        (departMinute, visit, breakMinutes) => {
          const schedule = scheduleOf(route, { departMinute, visits: [visit], breakMinutes });
          const steps = stepsOf({ route, schedule });

          expect(steps[0].fromMinute).toBe(departMinute);
          expect(steps.at(-1).toMinute).toBe(schedule.arrivals.at(-1));
          steps.slice(1).forEach((step, index) => {
            expect(step.fromMinute).toBe(steps[index].toMinute);
            expect(step.fromMinute % 15).toBe(0);
            expect(step.fromKm).toBe(steps[index].toKm);
          });
          for (const { fromKm, place } of steps) {
            expect(distanceKm({ lat: 48, lon: 7 }, place)).toBeCloseTo(fromKm / 1.33, 3);
          }
        },
      ),
    );
  });
});

describe('the minute at a kilometre', () => {
  it('is that of getting there, not of leaving', () => {
    const schedule = scheduleOf(route);
    const half = route.distanceKm / 2;

    expect(minuteAtKm(schedule, 0)).toBe(540);
    expect(minuteAtKm(schedule, half)).toBeCloseTo(schedule.arrivals[1], 6);
    expect(minuteAtKm(schedule, half / 2)).toBeCloseTo((540 + schedule.arrivals[1]) / 2, 6);
    expect(minuteAtKm(schedule, route.distanceKm)).toBe(schedule.arrivals.at(-1));
    // Rounded up a little, as the kilometres of a profile are.
    expect(minuteAtKm(schedule, route.distanceKm + 0.01)).toBeCloseTo(schedule.arrivals.at(-1), 0);
  });

  it('is the departure where the day begins with a stop', () => {
    const parts = [{ kind: 'visit', fromMinute: 540, toMinute: 600, fromKm: 0, toKm: 0 }];
    expect(minuteAtKm({ parts }, 0)).toBe(540);
  });
});

describe('a place on the outline', () => {
  it('is measured once for a route', () => {
    expect(positionsOn(route)).toBe(positionsOn(route));
    expect(positionsOn({ ...route })).not.toBe(positionsOn(route));
  });

  it('is the same whether or not the points are known', () => {
    const withPoints = { ...route, points: [[0, 0]] };
    expect(positionsOn(withPoints)(40)).toEqual(positionsOn(route)(40));
  });
});
