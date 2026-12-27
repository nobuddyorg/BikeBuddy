'use strict';

const { toStays, nearestStays } = require('./nominatimStays');
const { websiteSchema, phoneSchema } = require('./tripValueSchemas');
const { HOTELS_AROUND_MILTENBERG } = require('../../test/fixtures/nominatimAnswers');

const [HILL] = HOTELS_AROUND_MILTENBERG;
const withTags = (extratags) => toStays([{ ...HILL, extratags }])[0];
const factsWith = (tags) => {
  const { name, detail, lat, lon, ...facts } = withTags(tags);
  expect([name, detail, lat, lon]).not.toContain(undefined);
  return facts;
};

describe('toStays', () => {
  it('names each house, its street, its number to call, its page and its hours', () => {
    expect(toStays(HOTELS_AROUND_MILTENBERG)).toStrictEqual([
      {
        name: 'Hotel on the Hill, Miltenberg',
        detail: 'Hauptstraße 5, Landkreis Miltenberg, Bayern, Deutschland',
        lat: 49.75,
        lon: 9.3,
      },
      {
        name: 'Hotel at the Bridge, Miltenberg',
        detail: 'Hauptstraße 5, Landkreis Miltenberg, Bayern, Deutschland',
        lat: 49.704,
        lon: 9.265,
        phone: '+49 000 000000',
        website: 'https://bridge.example/',
        checkInFromMinute: 900,
        checkInUntilMinute: 1230,
        checkOutUntilMinute: 660,
      },
    ]);
  });

  it('keeps two houses of one name, and leaves out one without a name', () => {
    const stays = toStays([HILL, { ...HILL, lat: '49.8' }, { ...HILL, name: '', address: {} }]);

    expect(stays.map(({ lat }) => lat)).toEqual([49.75, 49.8]);
  });

  it.each([null, undefined, {}])('knows no more of a house with the tags %s', (tags) => {
    expect(factsWith(tags)).toStrictEqual({});
  });

  it('takes the number and the page from the other tag as well', () => {
    expect(
      factsWith({ 'contact:phone': '0123 456', 'contact:website': 'https://hill.example' }),
    ).toStrictEqual({ phone: '0123 456', website: 'https://hill.example' });
  });

  it('takes only what a trip can store: the first number that can be called, a safe page', () => {
    const { phone, website } = factsWith({
      phone: 'reception; 0123 456;0123 457',
      website: 'http://hill.example; https://hill.example',
    });

    expect([phone, website]).toEqual(['0123 456', 'https://hill.example']);
    expect(phoneSchema.safeParse(phone).success).toBe(true);
    expect(websiteSchema.safeParse(website).success).toBe(true);
    expect(factsWith({ phone: 'by letter', website: 'javascript:alert(1)' })).toStrictEqual({});
  });

  it.each([
    ['15:00', { checkInFromMinute: 900 }],
    [' 7:30 ', { checkInFromMinute: 450 }],
    ['15:00+', { checkInFromMinute: 900 }],
    ['15:00-22:00', { checkInFromMinute: 900, checkInUntilMinute: 1320 }],
    ['15:00 – 22:15', { checkInFromMinute: 900, checkInUntilMinute: 1335 }],
    ['15:00-23:59', { checkInFromMinute: 900, checkInUntilMinute: 1439 }],
    ['15:00-24:00', { checkInFromMinute: 900 }],
    // Past midnight: the trip holds hours of one day.
    ['15:00-02:00', { checkInFromMinute: 900 }],
    ['15:00-15:00', { checkInFromMinute: 900 }],
    ['25:00', {}],
    ['25:00-10:00', {}],
    ['24:00', {}],
    ['15:60', {}],
    ['15:00-22:60', {}],
    ['from 15:00', {}],
    ['15:00 or so', {}],
    ['Mo-Fr 15:00', {}],
    ['any time', {}],
  ])('reads the check-in %s', (checkIn, facts) => {
    expect(factsWith({ check_in: checkIn })).toStrictEqual(facts);
  });

  it.each([
    ['11:00', { checkOutUntilMinute: 660 }],
    ['07:00-10:30', { checkOutUntilMinute: 630 }],
    ['late', {}],
  ])('reads the check-out %s', (checkOut, facts) => {
    expect(factsWith({ check_out: checkOut })).toStrictEqual(facts);
  });
});

describe('nearestStays', () => {
  it('gives at most twelve, the nearest first', () => {
    const at = { lat: 49, lon: 9 };
    const stays = Array.from({ length: 14 }, (_, index) => ({
      name: `Hotel ${index}`,
      lat: 49 + (index % 2 ? 1 : -1) * (14 - index) * 0.01,
      lon: 9,
    }));

    const nearest = nearestStays(stays, at);

    expect(nearest.map(({ name }) => name)).toEqual(
      stays
        .toReversed()
        .slice(0, 12)
        .map(({ name }) => name),
    );
  });
});
