import { beforeEach, describe, expect, it } from 'vitest';
import { daySchedule } from '../src/lib/daySchedule.js';
import {
  firstMinute,
  isRiding,
  lastMinute,
  placeNear,
  riderAt,
  roughness,
  spanOf,
} from '../src/lib/rainRide.js';

/** Two hours to the north with a stop of half an hour in the middle. */
const checkpoints = [
  { pointIndex: 0, km: 0, seconds: 0 },
  { pointIndex: 1, km: 60, seconds: 3600 },
  { pointIndex: 2, km: 120, seconds: 7200 },
];
const points = [
  [48, 7],
  [48.5, 7],
  [49, 7],
];
let schedule;
beforeEach(() => {
  schedule = daySchedule({ checkpoints, visits: [30], departMinute: 540, breakMinutes: 20 });
});
const route = { points, checkpoints, distanceKm: 120 };

describe('the rider on the rain map', () => {
  it.each([
    [0, 48],
    [540, 48],
    [570, 48.25],
    [600, 48.5],
    [629, 48.5],
    [660, 48.75],
    [1425, 49],
  ])('is at minute %i on the line', (minute, lat) => {
    const place = riderAt({ route, schedule }, minute);
    expect(place.lat).toBeCloseTo(lat, 3);
    expect(place.lon).toBe(7);
  });

  it('is on the outline before the points are there', () => {
    const outline = [points[0], points[2]];
    const place = riderAt({ route: { ...route, points: undefined, outline }, schedule }, 570);
    expect(place.lat).toBeCloseTo(48.25, 3);
  });

  it('is under way from the first to the last minute', () => {
    expect(spanOf(schedule)).toEqual({ fromMinute: 540, toMinute: 690 });
  });

  it.each([
    [539, false],
    [540, true],
    [599, true],
    [600, false],
    [629, false],
    [630, true],
    [690, false],
  ])('rides at minute %i: %s', (minute, expected) => {
    expect(isRiding(schedule, minute)).toBe(expected);
  });
});

describe('the slider', () => {
  const ride = { fromMinute: 550, toMinute: 690 };

  it.each([
    ['before the day', -900, 540],
    ['before the ride', 549, 540],
    ['when the rider leaves', 550, 540],
    ['during the ride', 634.5, 630],
    ['on arrival', 690, 540],
  ])('begins %s at the right minute', (_, now, expected) => {
    expect(firstMinute(ride, now)).toBe(expected);
  });

  it.each([
    [690, 1425],
    [1425, 1425],
    [1426, 1440],
    [1440, 1440],
    [1501, 1515],
  ])('of a ride until %i ends at %i', (toMinute, expected) => {
    expect(lastMinute({ fromMinute: 540, toMinute })).toBe(expected);
  });
});

describe('the place to name', () => {
  const rider = { lat: 48, lon: 7 };
  const NEAR = { name: 'Near', lat: 48.05, lon: 7 };
  const NEARER = { name: 'Nearer', lat: 48.02, lon: 7 };

  it('is the nearest with a name', () => {
    const nameless = { ...rider, name: '' };
    expect(placeNear([NEAR, nameless, NEARER], rider)).toBe('Nearer');
    expect(placeNear([NEARER, NEAR], rider)).toBe('Nearer');
  });

  it('is no more than 15 km away, to the kilometre', () => {
    const kmNorth = (km) => ({ name: 'North', lat: 48 + km / 111.195, lon: 7 });
    expect(placeNear([kmNorth(15.4)], rider)).toBe('North');
    expect(placeNear([kmNorth(15.6)], rider)).toBeUndefined();
    expect(placeNear([], rider)).toBeUndefined();
  });
});

describe('how roughly pictures tell the time of the rain', () => {
  const ride = { fromMinute: 550, toMinute: 600 };
  const every = (hours) => () => ({ hours });

  it('is by the hours they sum up', () => {
    expect(roughness(every(1), { ride, nowMinute: 0 })).toBe(4);
    expect(roughness(every(3), { ride, nowMinute: 0 })).toBe(12);
    expect(roughness(every(0), { ride, nowMinute: 0 })).toBe(0);
    expect(roughness(() => undefined, { ride, nowMinute: 0 })).toBe(96);
  });

  it('is that of what is left of the ride', () => {
    const asked = [];
    const pictureAt = (minute) => {
      asked.push(minute);
      return { hours: 1 };
    };
    expect(roughness(pictureAt, { ride, nowMinute: 575 })).toBe(2);
    expect(asked).toEqual([570, 585]);
    expect(roughness(pictureAt, { ride, nowMinute: 600 })).toBe(0);
  });
});
