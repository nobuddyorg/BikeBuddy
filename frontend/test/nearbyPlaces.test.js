import { describe, expect, it } from 'vitest';
import { hotelsNearby, isToSleepAt, nearestPlaces, NEARBY_KINDS } from '../src/lib/nearbyPlaces.js';

const AT = { lat: 47, lon: 8 };
// Of latitude, near enough.
const KM = 1 / 111.195;

const place = (changes) => ({ kind: 'fuel', name: 'Avia', ...AT, ...changes });
const north = (km, changes) => place({ lat: AT.lat + km * KM, ...changes });
const answer = (places, isCut = false) => ({ places, isCut });
const nearest = (places, asked) =>
  nearestPlaces(answer(places), { at: AT, leg: 0, ...asked }).places;
const namesOf = (places) => places.map(({ name }) => name);

describe('places on the way', () => {
  it('are of eight kinds', () => {
    expect(NEARBY_KINDS).toEqual([
      'fuel',
      'food',
      'viewpoint',
      'sight',
      'pass',
      'motorcycleShop',
      'campSite',
      'hotel',
    ]);
  });

  it('are to sleep at where that is what they are for', () => {
    expect(NEARBY_KINDS.filter((kind) => isToSleepAt({ kind }))).toEqual(['campSite', 'hotel']);
  });

  it('are none where nothing was found', () => {
    expect(nearestPlaces(answer([]), { at: AT, leg: 0 })).toEqual({ places: [], isMore: false });
  });

  it('come with the nearest first, as the crow flies from where the rider asked', () => {
    const [near, far] = nearest([north(5, { name: 'Far' }), north(2, { name: 'Near' })]);

    expect(namesOf([near, far])).toEqual(['Near', 'Far']);
    expect(near.distanceKm).toBeCloseTo(2, 3);
    expect(near).not.toHaveProperty('fromRouteKm');
  });

  it('are twelve at most, and say that there are more', () => {
    const many = Array.from({ length: 13 }, (_, index) => north(index));

    const { places, isMore } = nearestPlaces(answer(many), { at: AT, leg: 0 });

    expect([places.length, isMore]).toEqual([12, true]);
    expect(places.at(-1).distanceKm).toBeCloseTo(11, 3);
    expect(nearestPlaces(answer(many.slice(1)), { at: AT, leg: 0 }).isMore).toBe(false);
    expect(nearestPlaces(answer([], true), { at: AT, leg: 0 }).isMore).toBe(true);
  });
});

describe('hotels', () => {
  const found = { name: 'Inn', detail: 'Pass Road 3', ...AT };

  it('are a kind of their own', () => {
    expect(hotelsNearby({ places: [found] })).toEqual({
      places: [{ ...found, kind: 'hotel' }],
      isCut: false,
    });
  });

  it('may be more than the twelve that are answered', () => {
    const some = (length) => hotelsNearby({ places: Array.from({ length }, () => found) });

    expect(some(11).isCut).toBe(false);
    expect(some(12).isCut).toBe(true);
  });

  it('keep what the night takes over from them', () => {
    const facts = {
      checkInFromMinute: 0,
      checkInUntilMinute: 1200,
      checkOutUntilMinute: 600,
      countryCode: 'FR',
      regionCodes: ['FR-88'],
    };
    const [inn] = nearest([{ ...found, ...facts, detail: ' Pass\nRoad\u202E 3 ', kind: 'hotel' }]);

    expect(inn).toMatchObject({ ...facts, detail: 'Pass Road 3' });
  });
});

describe('beside the route', () => {
  // 100 km to the east, a stop there, and back a little farther north.
  const EAST = 1.3187;
  const line = {
    points: [
      [47, 8],
      [47, 8 + EAST],
      [47 + 4 * KM, 8 + EAST],
      [47 + 4 * KM, 8],
    ],
    marks: [
      { index: 0, km: 0 },
      { index: 3, km: 204 },
    ],
    stopKms: [102],
  };
  const near = (km, places) => nearest(places, { leg: km < 102 ? 0 : 1, way: { line, km } });

  it('it is said how far from it they are', () => {
    const [{ fromRouteKm }] = near(0, [north(-1.5)]);

    expect(fromRouteKm).toBeCloseTo(1.5, 2);
  });

  it('they go between the stops where the route comes by them', () => {
    const beforeStop = place({ lon: 8 + EAST - 0.05 });
    const behindStop = place({ lat: 47 + 4 * KM, lon: 8 + EAST - 0.05 });

    expect(near(100, [beforeStop, behindStop]).map(({ stopIndex }) => stopIndex)).toEqual([0, 1]);
  });

  it('they stay in the part of the day that was meant, where the route comes by again', () => {
    // Nearer to the way back, but asked for on the way out.
    const besideBoth = north(3);

    expect(near(10, [besideBoth])[0].stopIndex).toBe(0);
    expect(near(200, [besideBoth])[0].stopIndex).toBe(1);
  });

  it('they are of the same stretch for 20 kilometres', () => {
    const wayBack = place({ lat: 47 + 4 * KM, lon: 8 });

    const asked = { leg: 7, way: { line, km: 183.9 } };
    expect(nearest([wayBack], asked)[0].stopIndex).toBe(7);
    expect(nearest([wayBack], { ...asked, way: { line, km: 184 } })[0].stopIndex).toBe(1);
  });

  it('they go where the rider asked as long as there is no route', () => {
    expect(nearest([north(1)], { leg: 3 })[0].stopIndex).toBe(3);
  });

  it('only a pass the route goes over is one', () => {
    const passes = [0.1, 0.2, 0.21, 3].map((km) => north(-km, { kind: 'pass', name: `${km}` }));

    expect(namesOf(near(0, passes))).toEqual(['0.1', '0.2']);
    expect(nearest(passes)).toEqual([]);
    expect(near(0, [north(-3, { kind: 'viewpoint' })])).toHaveLength(1);
  });

  it('there are not more passes because some lie beside it', () => {
    const passes = Array.from({ length: 13 }, () => north(-3, { kind: 'pass' }));

    expect(nearestPlaces(answer(passes), { at: AT, leg: 0, way: { line, km: 0 } })).toEqual({
      places: [],
      isMore: false,
    });
  });
});

describe('what strangers wrote', () => {
  const read = (changes) => nearest([place(changes)])[0];

  it('keeps its letters, whatever the language', () => {
    expect(read({ name: 'Café “Zur Höhe” ⛽ مقهى' }).name).toBe('Café “Zur Höhe” ⛽ مقهى');
  });

  it.each([
    ['turns no text around it', 'Avia\u202Egnp.exe', 'Avia gnp.exe'],
    ['is one line', '  Avia\n\r\u2028\u2029\tNord ', 'Avia Nord'],
    ['is no name where nothing can be seen', '\u200B \u2066\u2069', ''],
  ])('%s', (_title, name, shown) => {
    expect(read({ name }).name).toBe(shown);
  });

  it('is the same for the hours, which are missing where there is nothing to see', () => {
    expect(read({ hours: 'Mo-Fr\u202E 08:00' }).hours).toBe('Mo-Fr 08:00');
    expect(read({ hours: '\u200B' })).not.toHaveProperty('hours');
    expect(read({})).not.toHaveProperty('hours');
  });

  it.each([
    'javascript:alert(1)',
    'http://station.example/',
    'https://bank.example@evil.example/',
    'https://station.example/ onclick=1',
  ])('is no link: %s', (website) => {
    expect(read({ website })).not.toHaveProperty('website');
  });

  it('is a link or a number where it is one', () => {
    const facts = { website: 'https://station.example/', phone: ' +33 3 00 00 00 ' };

    expect(read(facts)).toMatchObject({ website: facts.website, phone: '+33 3 00 00 00' });
    expect(read({ phone: '+33;ext=1' })).not.toHaveProperty('phone');
    expect(read({})).not.toHaveProperty('phone');
  });

  it('brings nothing else along', () => {
    expect(Object.keys(read({ onclick: 'x', stopIndex: 9 })).toSorted()).toEqual(
      ['distanceKm', 'kind', 'lat', 'lon', 'name', 'stopIndex'].toSorted(),
    );
    expect(read({ stopIndex: 9 }).stopIndex).toBe(0);
  });
});
