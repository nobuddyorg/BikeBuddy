'use strict';

const { NEARBY_KINDS, nearbyQuery, toNearbyPlaces } = require('./overpassPlaces');
const FOOD = require('../../test/fixtures/services/overpass-food-vosges-first6.json');
const FUEL = require('../../test/fixtures/services/overpass-fuel-alps.json');

const AT = { lat: 48.07, lon: 6.88 };
const STATION = { type: 'node', lat: 48.1, lon: 6.9, tags: { name: 'Station' } };
const placesOf = (...elements) => toNearbyPlaces({ elements }, 'fuel').places;
const withTags = (tags) => placesOf({ ...STATION, tags })[0];

describe('nearbyQuery', () => {
  it('asks for one kind in a circle, with an end to time, memory and answer', () => {
    expect(nearbyQuery({ kind: 'fuel', at: AT })).toBe(
      '[out:json][timeout:10][maxsize:33554432];' +
        '(nwr["amenity"="fuel"](around:10000,48.07,6.88););out tags center 40;',
    );
  });

  it('asks for cafés and restaurants together, and closer by', () => {
    expect(nearbyQuery({ kind: 'food', at: AT })).toContain(
      '(nwr["amenity"="cafe"](around:3000,48.07,6.88);' +
        'nwr["amenity"="restaurant"](around:3000,48.07,6.88););out tags center 60;',
    );
  });

  it.each([
    ['viewpoint', '"tourism"="viewpoint"](around:5500,', 40],
    ['pass', '"mountain_pass"="yes"](around:10000,', 40],
    ['motorcycleShop', '"shop"="motorcycle"](around:10000,', 40],
    ['campSite', '"tourism"="camp_site"](around:10000,', 40],
  ])('knows a %s by its tag', (kind, tag, most) => {
    const query = nearbyQuery({ kind, at: AT });

    expect(query).toContain(tag);
    expect(query).toContain(`out tags center ${most};`);
    expect(NEARBY_KINDS).toContain(kind);
  });
});

it('asks only for sights with a name, whatever they are', () => {
  const kinds = [
    '"tourism"="attraction"',
    ...['castle', 'monastery', 'monument', 'ruins'].map((kind) => `"historic"="${kind}"`),
  ];
  const wanted = kinds.map((tag) => `nwr[${tag}]["name"](around:5500,48.07,6.88);`);

  expect(nearbyQuery({ kind: 'sight', at: AT })).toContain(
    `(${wanted.join('')});out tags center 60;`,
  );
});

describe('toNearbyPlaces', () => {
  it('reads places and buildings with what is known of them', () => {
    const { places, isCut } = toNearbyPlaces(FUEL, 'fuel');

    expect(isCut).toBe(false);
    expect(places.slice(0, 2)).toMatchObject([
      { kind: 'fuel', name: 'Hubrol', lat: 46.6176895, lon: 8.5659699, hours: '24/7' },
      { kind: 'fuel', name: 'Tankstelle Mattli', lat: 46.7075523, lon: 8.6004268 },
    ]);
    expect(places).toHaveLength(FUEL.elements.length);
  });

  it('takes over a number and a page only as a trip can store them', () => {
    const [hotel] = toNearbyPlaces(FOOD, 'food').places;

    expect(hotel).toStrictEqual({
      kind: 'food',
      name: 'Hôtel Restaurant Beau-rivage',
      lat: 48.0708971,
      lon: 6.8677336,
      phone: '+33 3 29 63 22 28',
      website: 'https://www.beau-rivage-hotel.fr',
    });
  });

  it('names one after its brand, and none after its operator', () => {
    expect(withTags({ brand: 'Avia', operator: 'Ada Lovelace' }).name).toBe('Avia');
    expect(withTags({ operator: 'Ada Lovelace' })).toStrictEqual({
      ...{ kind: 'fuel', name: '', lat: 48.1, lon: 6.9 },
    });
    expect(placesOf({ lat: 48.1, lon: 6.9 })[0].name).toBe('');
  });

  it('cuts texts to what a stop can carry', () => {
    const { name, hours } = withTags({ name: 'x'.repeat(201), opening_hours: 'y'.repeat(201) });

    expect([name.length, hours.length]).toEqual([200, 200]);
  });

  it('leaves out what is not open to all, or nowhere', () => {
    const closed = ['no', 'private'].map((access) => ({ ...STATION, tags: { access } }));

    expect(placesOf(...closed, { tags: { name: 'Lost' } }, { lat: 48.1, tags: {} })).toEqual([]);
    expect(placesOf({ ...STATION, tags: { access: 'customers' } })).toHaveLength(1);
  });

  it.each([
    ['nothing', null],
    ['a name that is no text', { ...STATION, tags: { name: 7 } }],
    ['hours that are no text', { ...STATION, tags: { opening_hours: {} } }],
    ['a number that is no text', { ...STATION, tags: { phone: 110 } }],
    ['no tags', { ...STATION, tags: null }],
    ['a place off the earth', { ...STATION, lat: 1e9 }],
  ])('leaves out %s, and keeps the others', (_title, element) => {
    expect(placesOf(element, STATION)).toEqual([expect.objectContaining({ name: 'Station' })]);
  });

  it('takes no more than it asked for', () => {
    expect(placesOf(...Array.from({ length: 41 }, () => STATION))).toHaveLength(40);
  });

  it('says when there may be more, also where some are left out', () => {
    const many = (count) =>
      Array.from({ length: count }, () => ({ ...STATION, tags: { access: 'private' } }));

    expect(toNearbyPlaces({ elements: many(40) }, 'fuel').isCut).toBe(true);
    expect(toNearbyPlaces({ elements: many(39) }, 'fuel').isCut).toBe(false);
    expect(toNearbyPlaces({ elements: many(59) }, 'food').isCut).toBe(false);
  });
});
