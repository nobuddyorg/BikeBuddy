'use strict';

const { NOT_CHECKED, closureAnswer } = require('./closureAnswer');

const at = { lat: 46.5286, lon: 10.4531 };
const OPEN = { closed: false };

/** A day of `km`, and how much longer it is at the time of the ride. */
const longerBy = (detourKm, km) =>
  closureAnswer({
    always: { distanceKm: km, durationSeconds: 4000 },
    then: { distanceKm: km + detourKm, durationSeconds: 4600 },
    at,
  });

describe('a road at the time of a day', () => {
  it('is closed where the way is much longer then, as over the Stelvio in January', () => {
    expect(
      closureAnswer({
        always: { distanceKm: 47, durationSeconds: 4352 },
        then: { distanceKm: 97.8, durationSeconds: 10_844 },
        at,
      }),
    ).toEqual({ closed: true, at, detourKm: 50.8, detourSeconds: 6492 });
  });

  it('counts from more than 5 km, or on a short way more than a tenth', () => {
    expect(longerBy(5, 200)).toEqual(OPEN);
    expect(longerBy(5.5, 200)).toMatchObject({ closed: true, detourKm: 5.5 });
    expect(longerBy(2, 20)).toEqual(OPEN);
    expect(longerBy(2.5, 20)).toMatchObject({ closed: true, detourKm: 2.5 });
  });

  it('is not known to be closed where the way is the same or shorter', () => {
    expect(longerBy(0, 100)).toEqual(OPEN);
    expect(longerBy(-30, 100)).toEqual(OPEN);
  });

  it('is closed without a detour where no way is left', () => {
    expect(closureAnswer({ always: { distanceKm: 47, durationSeconds: 4352 }, at })).toEqual({
      closed: true,
      at,
    });
  });
});

it('a day that could not be compared is not known to be closed, and says so', () => {
  expect(NOT_CHECKED).toEqual({ closed: false, unchecked: true });
  expect(Object.isFrozen(NOT_CHECKED)).toBe(true);
});
