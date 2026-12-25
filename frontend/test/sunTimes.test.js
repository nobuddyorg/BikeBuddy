import { describe, it, expect } from 'vitest';
import { sunTimes } from '../src/lib/sunTimes.js';

// Calculated with PyEphem 4.2.1 (upper edge of the sun, 34 minutes of arc of refraction).
const ALMANAC = [
  ['Frankfurt in June', 50.1109, 8.6821, '2027-06-03', 120, 319.5, 1287.8],
  ['Frankfurt in December', 50.1109, 8.6821, '2027-12-21', 60, 501.5, 984.9],
  ['Berlin at the equinox', 52.52, 13.405, '2027-03-20', 60, 369.8, 1099.0],
  ['Sydney in summer', -33.8688, 151.2093, '2027-01-05', 660, 350.4, 1209.9],
  ['Quito', -0.18, -78.47, '2027-11-03', -300, 353.8, 1081.1],
  ['Trondheim in June', 63.43, 10.395, '2027-06-21', 120, 182.4, 1417.9],
  ['Trondheim in December', 63.43, 10.395, '2027-12-21', 60, 601.2, 871.5],
  ['Reykjavik, where it sets after midnight', 64.147, -21.943, '2027-06-21', 0, 175.3, 1443.8],
  ['Denver', 39.74, -104.99, '2030-09-12', -360, 398.4, 1153.1],
  ['Porto', 41.15, -8.61, '2027-02-11', 0, 454.6, 1083.3],
  ['Palermo in 2090', 38.1157, 13.3613, '2090-10-25', 60, 385.5, 1035.1],
  ['Invercargill in autumn', -46.41, 168.35, '2027-03-20', 780, 467.7, 1199.9],
  ['Auckland', -36.85, 174.76, '2027-07-02', 720, 454.6, 1035.3],
];

describe('sunrise and sunset', () => {
  it.each(ALMANAC)('in %s', (_place, lat, lon, date, utcOffsetMinutes, rise, set) => {
    const { riseMinute, setMinute } = sunTimes({ lat, lon, date, utcOffsetMinutes });

    expect(Math.abs(riseMinute - rise)).toBeLessThan(0.75);
    expect(Math.abs(setMinute - set)).toBeLessThan(0.75);
    expect([riseMinute, setMinute].every(Number.isInteger)).toBe(true);
  });

  it('are absent in the polar day and the polar night', () => {
    const tromso = { lat: 69.65, lon: 18.96, utcOffsetMinutes: 60 };

    expect(sunTimes({ ...tromso, date: '2027-07-01' })).toEqual({});
    expect(sunTimes({ ...tromso, date: '2027-12-21' })).toEqual({});
  });
});
