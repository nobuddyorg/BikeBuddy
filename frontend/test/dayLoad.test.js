import { describe, it, expect } from 'vitest';
import { dayLoad, medianSeconds, splitPoint } from '../src/lib/dayLoad.js';
import { DAY_ROUTE } from './trips.js';

const HOUR = 3600;
const load = ({ hours = 3, arrives = 1080, ...changes } = {}) =>
  dayLoad({
    ...{ route: { durationSeconds: hours * HOUR }, schedule: { arrivals: [540, arrives] } },
    ...{ longDayHours: 7, medianSeconds: 4 * HOUR },
    ...changes,
  });

describe('a day', () => {
  it('may be just right', () => {
    expect(load()).toEqual([]);
    expect(load({ stay: {}, sunsetMinute: 1080 })).toEqual([]);
  });

  it('arrives after the hotel has closed', () => {
    const stay = { checkInFromMinute: 900, checkInUntilMinute: 1070 };

    expect(load({ stay })).toEqual([{ kind: 'afterCheckIn', minutes: 10 }]);
    expect(load({ stay: { ...stay, checkInUntilMinute: 1080 } })).toEqual([]);
    expect(load({ stay: { checkInFromMinute: 900, checkInUntilMinute: 60 } })).toEqual([]);
    expect(load({ stay: { checkInUntilMinute: 60 } })).toEqual([]);
  });

  it('is long from the hours the rider has set', () => {
    expect(load({ hours: 7, medianSeconds: 7 * HOUR })).toEqual([
      { kind: 'long', seconds: 7 * HOUR },
    ]);
    expect(load({ hours: 6.9, medianSeconds: 7 * HOUR })).toEqual([]);
  });

  it('arrives after sunset', () => {
    expect(load({ sunsetMinute: 1050 })).toEqual([{ kind: 'afterSunset', minutes: 30 }]);
  });

  it('is far longer than the others, and long enough to matter', () => {
    const uneven = (hours, median) => load({ hours, medianSeconds: median * HOUR });

    expect(uneven(5, 3)).toEqual([{ kind: 'uneven', seconds: 5 * HOUR, medianSeconds: 3 * HOUR }]);
    expect(uneven(4.5, 3)).toEqual([]);
    expect(uneven(4, 2)).toEqual([]);
  });

  it('says the most serious first', () => {
    const everything = load({
      ...{ hours: 9, sunsetMinute: 1000, medianSeconds: HOUR },
      stay: { checkInUntilMinute: 1000 },
    });

    expect(everything.map(({ kind }) => kind)).toEqual([
      ...['afterCheckIn', 'long', 'afterSunset', 'uneven'],
    ]);
  });
});

it.each([
  ['none', [], 0],
  ['one', [5], 5],
  ['two', [9, 5], 7],
  ['three', [100, 20, 3], 20],
  ['four', [1, 100, 4, 2], 3],
])('the riding time in the middle of %s', (_name, seconds, expected) => {
  expect(medianSeconds(seconds.map((durationSeconds) => ({ durationSeconds })))).toBe(expected);
});

it.each([
  [0, 0],
  [45, 46.05],
  [90, 92.1],
  [120, 122.25],
  [150, 152.4],
  [300, 152.4],
])('after %i minutes of riding the day is split at kilometre %d', (ridingMinutes, km) => {
  expect(splitPoint(DAY_ROUTE, { ridingMinutes })).toBeCloseTo(km);
});
