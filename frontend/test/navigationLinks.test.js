import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  avoidsMotorways,
  coordinatesText,
  isAppleDevice,
  navigationLinks,
  phoneLink,
  positionLink,
} from '../src/lib/navigationLinks.js';
import { DAY_IDS, TRIP_BODY } from './trips.js';

const PLACES = [
  { lat: 48.7246, lon: 7.339 },
  { lat: 48.4373, lon: 7.4049 },
  { lat: 47.901, lon: 7.098 },
  { lat: 48.1307, lon: 8.234 },
  { lat: 48.0794, lon: 7.3585 },
];
const queryOf = (href) => [...new URL(href).searchParams];

describe('a link to Google Maps', () => {
  it('leads over three stops at most to the fourth place', () => {
    const { href, taken } = navigationLinks({ ahead: PLACES, avoidsMotorways: true }).google;
    expect(new URL(href).origin + new URL(href).pathname).toBe('https://www.google.com/maps/dir/');
    expect(queryOf(href)).toEqual([
      ['api', '1'],
      ['destination', '48.13070,8.23400'],
      ['waypoints', '48.72460,7.33900|48.43730,7.40490|47.90100,7.09800'],
      ['travelmode', 'driving'],
      ['avoid', 'highways'],
      ['dir_action', 'navigate'],
    ]);
    expect(taken).toBe(4);
  });

  it('leads straight to the only place, and over motorways', () => {
    const { google } = navigationLinks({ ahead: PLACES.slice(0, 1), avoidsMotorways: false });
    expect(queryOf(google.href)).toEqual([
      ['api', '1'],
      ['destination', '48.72460,7.33900'],
      ['travelmode', 'driving'],
      ['dir_action', 'navigate'],
    ]);
    expect(google.taken).toBe(1);
  });
});

describe('a link to Apple Maps', () => {
  it('leads over all stops', () => {
    const { href, taken } = navigationLinks({ ahead: PLACES, avoidsMotorways: true }).apple;
    expect(new URL(href).origin + new URL(href).pathname).toBe('https://maps.apple.com/directions');
    expect(queryOf(href)).toEqual([
      ['destination', '48.07940,7.35850'],
      ['waypoint', '48.72460,7.33900'],
      ['waypoint', '48.43730,7.40490'],
      ['waypoint', '47.90100,7.09800'],
      ['waypoint', '48.13070,8.23400'],
      ['mode', 'driving'],
      ['avoid', 'highways'],
    ]);
    expect(taken).toBe(5);
  });

  it('may take motorways', () => {
    const { apple } = navigationLinks({ ahead: PLACES.slice(0, 1), avoidsMotorways: false });
    expect(queryOf(apple.href)).toEqual([
      ['destination', '48.72460,7.33900'],
      ['mode', 'driving'],
    ]);
  });
});

it('a link is made of numbers and separators only, wherever the places are', () => {
  const position = fc.record({
    lat: fc.double({ min: -90, max: 90, noNaN: true }),
    lon: fc.double({ min: -180, max: 180, noNaN: true }),
  });
  fc.assert(
    fc.property(
      fc.array(position, { minLength: 1, maxLength: 9 }),
      fc.boolean(),
      (ahead, avoids) => {
        const { google, apple } = navigationLinks({ ahead, avoidsMotorways: avoids });
        const links = [google.href, apple.href, positionLink(ahead[0])];
        expect(links.every((href) => /^https:\/\/[a-z./]+\?[\w.%&=#/-]+$/.test(href))).toBe(true);
        expect(links.every((href) => href.length < 2048)).toBe(true);
        expect(Math.max(google.taken, apple.taken)).toBeLessThanOrEqual(ahead.length);
      },
    ),
  );
});

describe('motorways', () => {
  const { d1, d2 } = DAY_IDS;
  const withDay = (dayId, changes) => ({
    ...TRIP_BODY,
    days: TRIP_BODY.days.map((day) => (day.id === dayId ? { ...day, ...changes } : day)),
  });

  it('are avoided on a day that has none, by itself or by the trip', () => {
    expect(avoidsMotorways(TRIP_BODY, d2)).toBe(true);
    expect(avoidsMotorways(withDay(d1, { motorwayKm: 0 }), d1)).toBe(true);
  });

  it('are not where the day allows some, or is only to get somewhere', () => {
    expect(avoidsMotorways(TRIP_BODY, d1)).toBe(false);
    expect(avoidsMotorways(withDay(d2, { motorwayKm: 10 }), d2)).toBe(false);
    expect(avoidsMotorways(withDay(d2, { transfer: true }), d2)).toBe(false);
  });
});

it.each([
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)', true],
  ['Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)', true],
  ['Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)', true],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', true],
  ['Mozilla/5.0 (Linux; Android 16; Pixel 9)', false],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', false],
])('%s is one of Apple: %s', (userAgent, isApple) => {
  expect(isAppleDevice(userAgent)).toBe(isApple);
});

it('a position is a mark on the map of OpenStreetMap', () => {
  expect(positionLink({ lat: 48.88, lon: -7.6400049 })).toBe(
    'https://www.openstreetmap.org/?mlat=48.88000&mlon=-7.64000#map=15/48.88000/-7.64000',
  );
});

it('a position is written to the metre, with a point in every language', () => {
  expect(coordinatesText({ lat: 48.123456, lon: 7.1 })).toBe('48.12346,7.10000');
});

describe('a phone number', () => {
  it.each([
    ['+33 0 00 00 00 00', 'tel:+33000000000'],
    ['+49 (0)89 123/456-7', 'tel:+49891234567'],
    ['(089) 12 34', 'tel:0891234'],
    [' +33 1 23 ', 'tel:+33123'],
    ['(0)89 1234', 'tel:0891234'],
    ['112', 'tel:112'],
  ])('%s becomes a link', (text, link) => {
    expect(phoneLink(text)).toBe(link);
  });

  it.each(['', '  ', '+', '12', '+1 2', 'ask Ben', '0891234 ext. 5', '123;ext=1', '123#', 'x 123'])(
    '"%s" is none',
    (text) => {
      expect(phoneLink(text)).toBe('');
    },
  );
});
