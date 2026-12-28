import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { distanceKm } from '../src/lib/earthDistance.js';
import { tripFromFile, tripToFile } from '../src/lib/tripFile.js';
import { TRIP_HELPERS } from './trips.js';
import { IDS, TRIER, countingIds, idAt, smallTrip } from './smallTrip.js';

const NOTHING = { notes: false, prices: false, contacts: false };
const EVERYTHING = { notes: true, prices: true, contacts: true };
/** From the hotel to the door in Trier, a point about every two kilometres. */
const HOME_POINTS = Array.from({ length: 101 }, (_, step) => [
  48.079 + (step / 100) * (TRIER.lat - 48.079),
  7.358 + (step / 100) * (TRIER.lon - 7.358),
]);
const HOME_LINE = {
  points: HOME_POINTS,
  profile: [
    [0, 200],
    [200, 300],
  ],
};
const ROUTES = new Map([[IDS.RIDE_HOME, HOME_LINE]]);
const HIDING = { homes: [], radiusKm: 5, shift: 0.5 };

const write = (trip, choice) => {
  const { text, ...others } = tripToFile(trip, { routes: ROUTES, include: NOTHING, ...choice });
  return { ...others, text, file: JSON.parse(text) };
};
const context = () => ({ newId: countingIds() });
const read = (file) => tripFromFile(JSON.stringify(file), context());

describe('tripToFile', () => {
  it('never writes a booking, and nothing else private unless asked to', () => {
    const { text, file } = write(smallTrip());
    expect(Object.keys(file)).toEqual(['format', 'version', 'trip', 'lines']);
    for (const secret of [
      'bookedFrom',
      'bookedNights',
      'price',
      '+33',
      'https://',
      'garage',
      'coat',
    ]) {
      expect(text).not.toContain(secret);
    }
    expect(text).not.toContain('friends');
    expect(text).not.toContain('Mondays');
    expect(file.trip.stays.map(({ status }) => status)).toEqual(['idea', 'idea']);
    expect(file).toMatchObject({ format: 'bikebuddy-trip', version: 2, trip: { description: '' } });
    expect(file.trip).not.toHaveProperty('calendarSequence');
    expect(file.trip).toMatchObject({
      name: 'To the Vosges',
      startDate: '2027-06-04',
      start: TRIER,
    });
  });

  it('writes what it is asked to', () => {
    const { trip } = write(smallTrip(), { include: EVERYTHING }).file;
    const { days, ideas, description, stays } = smallTrip();
    expect(trip).toMatchObject({ days, ideas, description });
    const { bookedFrom, bookedNights, ...hotel } = stays[0];
    expect([bookedFrom, bookedNights]).toEqual(['2027-06-04', 2]);
    expect(trip.stays[0]).toEqual({ ...hotel, status: 'idea' });
    expect(
      write(smallTrip(), { include: { ...NOTHING, prices: true } }).file.trip.stays[0],
    ).toEqual(expect.objectContaining({ price: hotel.price, note: '' }));
    const contacts = write(smallTrip(), { include: { ...NOTHING, contacts: true } }).file.trip
      .stays[0];
    expect(contacts).toMatchObject({ phone: hotel.phone, website: hotel.website });
    expect(contacts).not.toHaveProperty('price');
  });

  it('writes the list with the notes and the costs with the prices, and never a paper', () => {
    const trip = smallTrip(TRIP_HELPERS);
    const written = (include) => write(trip, { include: { ...NOTHING, ...include } }).file.trip;
    const [spray, { done, ...passport }] = TRIP_HELPERS.list;
    const { lines, ...settings } = TRIP_HELPERS.costs;

    expect(done).toBe(true);
    for (const field of ['list', 'costs', 'papers']) expect(written({})).not.toHaveProperty(field);
    expect(written({ notes: true }).list).toStrictEqual([spray, passport]);
    expect(written({ notes: true })).not.toHaveProperty('costs');
    expect(written({ prices: true }).costs).toStrictEqual({ ...settings, lines: [lines[0]] });
    expect(written({ prices: true })).not.toHaveProperty('list');
    expect(written(EVERYTHING)).not.toHaveProperty('papers');
  });

  it('writes no field the trip does not know, and no date where there is none', () => {
    const { startDate, ...undated } = smallTrip();
    expect(startDate).toBeDefined();
    const { file } = write({ ...undated, revision: 7, updatedAt: 'now' });
    expect(Object.keys(file.trip).sort()).toEqual([
      'days',
      'defaults',
      'description',
      'ideas',
      'kind',
      'name',
      'start',
      'stays',
    ]);
  });

  it('writes the lines of the days that keep one', () => {
    const { file, missingDayIds, hiddenCount } = write(smallTrip());
    expect(file.lines).toHaveLength(1);
    expect(file.lines[0]).toMatchObject({ lineId: IDS.LINE, points: HOME_POINTS });
    expect(file.lines[0].heights).toHaveLength(101);
    expect(file.lines[0].heights.at(-1)).toBe(300);
    expect([missingDayIds, hiddenCount]).toEqual([[], 0]);
  });

  it('makes an ordinary day of one whose line is not loaded, and says so', () => {
    const { file, missingDayIds } = write(smallTrip(), { routes: new Map() });
    expect(missingDayIds).toEqual([IDS.RIDE_HOME]);
    expect(file.lines).toEqual([]);
    expect(file.trip.days[3]).toEqual({
      id: IDS.RIDE_HOME,
      title: '',
      note: '',
      stops: [],
      end: { kind: 'start' },
    });
  });
});

describe('a trip without the home', () => {
  const near = { lat: TRIER.lat + 0.01, lon: TRIER.lon };
  const all = (file) => JSON.stringify(file.trip);

  it('names neither the start nor what lies near it', () => {
    const [first, ...others] = smallTrip().days;
    const days = [
      {
        ...first,
        stops: [{ id: idAt(40), name: 'Baker', ...near }, ...first.stops],
        avoid: [near, ...first.avoid],
        planB: {
          ...first.planB,
          stops: [{ id: idAt(41), name: 'Bridge', ...near }],
          avoid: [near],
        },
      },
      ...others,
      {
        id: idAt(42),
        title: '',
        note: '',
        stops: [],
        end: { kind: 'place', name: 'Garage', ...near },
      },
      { id: idAt(43), title: '', note: '', stops: [], end: { kind: 'stay', stayId: idAt(44) } },
    ];
    const [hotel, other] = smallTrip().stays;
    const stays = [
      { ...hotel, wakeUpAt: { name: 'Pump', ...near }, alternativeTo: idAt(44) },
      other,
      { ...other, id: idAt(44), name: 'Sofa', ...near },
    ];
    const ideas = [...smallTrip().ideas, { id: idAt(45), name: 'Museum', note: '', ...near }];
    const { file, hiddenCount } = write(smallTrip({ days, stays, ideas }), { hiding: HIDING });

    expect(file.trip).not.toHaveProperty('start');
    for (const name of ['Trier', 'Baker', 'Bridge', 'Garage', 'Sofa', 'Pump', 'Museum']) {
      expect(all(file)).not.toContain(name);
    }
    expect(all(file)).not.toContain(String(near.lat));
    expect(hiddenCount).toBe(4);
    const [changed] = file.trip.days;
    expect(changed.stops).toEqual(first.stops);
    expect(changed.avoid).toEqual(first.avoid);
    expect(changed.planB).toEqual({ stops: [] });
    expect(changed.end).toEqual(first.end);
    expect(file.trip.days.slice(-3).map(({ end }) => end)).toEqual(
      Array(3).fill({ kind: 'start' }),
    );
    expect(file.trip.stays[0]).not.toHaveProperty('alternativeTo');
    expect(file.trip.stays[1].alternativeTo).toBe(IDS.HOTEL);
    expect(file.trip.ideas).toMatchObject([{ name: 'Castle' }, { name: 'Buy a map' }]);
  });

  it('hides up to the very radius', () => {
    const home = { name: 'Home', lat: 0, lon: 0 };
    const stop = { name: 'Mill', lat: 0.04496608029593653, lon: 0 };
    expect(distanceKm(home, stop)).toBe(5);
    const [first] = smallTrip().days;
    const trip = smallTrip({
      start: home,
      days: [{ ...first, stops: [{ id: idAt(40), ...stop }] }],
    });
    expect(all(write(trip, { hiding: HIDING }).file)).not.toContain('Mill');
    expect(all(write(trip, { hiding: { ...HIDING, radiusKm: 4.9 } }).file)).toContain('Mill');
  });

  it('hides what lies near another home of the rider', () => {
    const hiding = { ...HIDING, homes: [{ lat: 49.12, lon: 6.177 }] };
    const { file, hiddenCount } = write(smallTrip(), { hiding });
    expect(all(file)).not.toContain('Metz');
    expect(hiddenCount).toBe(1);
    expect(file.trip.stays[0].wakeUpAt).toEqual(smallTrip().stays[0].wakeUpAt);
    expect(file.trip.days[2].end).toEqual({ kind: 'open' });
  });

  it('cuts a line off before it reaches the door, its heights with it', () => {
    const { file, hiddenCount } = write(smallTrip(), { hiding: HIDING });
    const [{ points, heights }] = file.lines;
    expect(hiddenCount).toBe(0);
    expect(points.length).toBeGreaterThan(90);
    expect(points).toEqual(HOME_POINTS.slice(0, points.length));
    expect(heights).toEqual(write(smallTrip()).file.lines[0].heights.slice(0, points.length));
    for (const [lat, lon] of points) expect(distanceKm({ lat, lon }, TRIER)).toBeGreaterThan(2);
  });

  it('makes an ordinary day of a line that never leaves home', () => {
    const points = HOME_POINTS.slice(-2);
    const routes = new Map([[IDS.RIDE_HOME, { points, profile: [] }]]);
    const { file, hiddenCount, missingDayIds } = write(smallTrip(), { routes, hiding: HIDING });
    expect(file.lines).toEqual([]);
    expect(file.trip.days[3]).not.toHaveProperty('lineId');
    expect([hiddenCount, missingDayIds]).toEqual([1, []]);
  });

  it('keeps a line without heights, and one of two points', () => {
    const points = HOME_POINTS.slice(0, 2);
    const routes = new Map([[IDS.RIDE_HOME, { points, profile: [] }]]);
    const { file } = write(smallTrip(), { routes, hiding: HIDING });
    expect(file.lines).toEqual([{ lineId: IDS.LINE, points, heights: [] }]);
  });
});

describe('tripFromFile', () => {
  it('reads what was written, as a trip of its own', () => {
    const { file } = write(smallTrip(), { include: EVERYTHING });
    const { trip, lines, needsStart } = read(file);
    expect(needsStart).toBe(false);
    expect(trip).toMatchObject({
      kind: 'trip',
      name: 'To the Vosges',
      calendarSequence: 0,
      start: TRIER,
    });

    const ids = [
      ...trip.days.flatMap(({ id, stops, planB }) => [id, ...stops, ...(planB?.stops ?? [])]),
      ...trip.stays,
      ...trip.ideas,
    ].map((part) => part.id ?? part);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^00000000-/);

    expect(trip.days[0].end.stayId).toBe(trip.stays[0].id);
    expect(trip.days[1].end.stayId).toBe(trip.stays[0].id);
    expect(trip.stays[1].alternativeTo).toBe(trip.stays[0].id);
    expect(lines).toEqual([{ ...file.lines[0], lineId: trip.days[3].lineId }]);

    // The same but for its ids.
    const nameless = (value) =>
      JSON.parse(
        JSON.stringify(value, (key, held) => (/id$|alternativeTo/i.test(key) ? 'id' : held)),
      );
    expect(nameless(trip)).toEqual(nameless({ ...file.trip, calendarSequence: 0 }));
  });

  it('starts at the first place where the file does not say from where', () => {
    const { file } = write(smallTrip(), { hiding: HIDING });
    expect(read(file)).toMatchObject({
      needsStart: true,
      trip: { start: { name: 'Metz', lat: 49.12, lon: 6.177 } },
    });
    const [first, ...others] = file.trip.days;
    const from = (day) =>
      read({ ...file, trip: { ...file.trip, days: [day, ...others] } }).trip.start;
    expect(from({ ...first, stops: [] })).toEqual({ name: 'Hotel Sonne', lat: 48.079, lon: 7.358 });
    const nice = { name: 'Nice', lat: 43.7, lon: 7.26 };
    expect(from({ ...first, stops: [], end: { kind: 'place', ...nice } })).toEqual(nice);
    expect(from({ ...first, stops: [], end: { kind: 'open' } }).name).toBe('Hotel Sonne');
  });

  it('needs no room for a start that is not there', () => {
    const { file } = write(smallTrip(), { hiding: HIDING });
    const long = (length) => 'x'.repeat(length);
    const parts = (count, part) =>
      Array.from({ length: count }, (_, index) => ({
        ...part,
        id: `${part.note.length}-${index}`,
      }));
    const end = { kind: 'place', name: '', lat: 1, lon: 1 };
    const full = (extra) => ({
      ...file.trip,
      name: 'x',
      description: long(100_000 - 42 * 2000 - 8 * 1901 - 1 + extra),
      days: parts(42, { title: '', note: long(2000), stops: [], end }),
      stays: [],
      ideas: parts(8, { name: 'x', note: long(1900) }),
    });
    expect(read({ ...file, lines: [], trip: full(0) })).toHaveProperty('trip');
    expect(read({ ...file, lines: [], trip: full(1) })).toEqual({ refused: 'invalid' });
  });

  it('refuses a trip that names no place at all', () => {
    const { file } = write(smallTrip(), { hiding: HIDING });
    const days = [{ id: 'a', title: '', note: '', stops: [], end: { kind: 'start' } }];
    expect(read({ ...file, lines: [], trip: { ...file.trip, days } })).toEqual({
      refused: 'noPlace',
    });
  });

  it('takes 31 days with a route, counted once the start is known', () => {
    const { file } = write(smallTrip(), { hiding: HIDING });
    const thereAndBack = (count) =>
      Array.from({ length: count }, (_, index) => ({
        ...{ id: `d${index}`, title: '', note: '', stops: [] },
        end: { kind: 'place', name: '', lat: index % 2, lon: 0 },
      }));
    const readDays = (days) => read({ ...file, lines: [], trip: { ...file.trip, days } });
    // The trip starts where its first day ends, which is a rest then.
    expect(readDays(thereAndBack(32))).toHaveProperty('trip');
    expect(readDays(thereAndBack(33))).toEqual({ refused: 'tooManyDays' });
  });

  it.each([
    ['no JSON', 'Day 1: Trier > Metz'],
    ['nothing', ''],
    ['null', 'null'],
    ['a number', '5'],
    ['a list', '[]'],
    ['another file', '{"format":"other"}'],
  ])('takes %s for no such file', (_, text) => {
    expect(tripFromFile(text, context())).toEqual({ refused: 'noTripFile' });
  });

  it('refuses the file of a newer app, and one of no known version', () => {
    const { file } = write(smallTrip());
    expect(read({ ...file, version: 3, more: 1 })).toEqual({ refused: 'newerVersion' });
    for (const version of [0, '1', '2', null, undefined, { toString: {} }]) {
      expect(read({ ...file, version })).toEqual({ refused: 'invalid' });
    }
  });

  it('still reads the files of the app before the list and the costs', () => {
    const { file } = write(smallTrip());

    expect(read({ ...file, version: 1 })).toEqual(read(file));
  });

  it('gives everything ids of its own, also the list, costs and papers', () => {
    const { file } = write(smallTrip());
    const { list, costs, papers } = TRIP_HELPERS;
    const { trip } = read({ ...file, trip: { ...file.trip, list, costs, papers } });
    const parts = [...trip.list, ...trip.costs.lines, ...trip.papers];
    const known = [...list, ...costs.lines, ...papers].map(({ id }) => id);

    expect(parts).toHaveLength(6);
    expect(parts.filter(({ id }) => known.includes(id))).toEqual([]);
    expect(trip.list.map(({ text }) => text)).toEqual(['Chain spray', 'Passport']);
    expect(trip.costs).toMatchObject({ people: 2, litresPer100Km: 5.5 });
    expect(trip.papers[0].url).toBe(papers[0].url);
  });

  it('refuses what the API would refuse', () => {
    const { file } = write(smallTrip());
    const [line] = file.lines;
    const others = [
      { ...file, extra: 1 },
      { ...file, trip: undefined },
      { ...file, trip: 'trip' },
      { ...file, trip: { ...file.trip, userId: 'u1' } },
      { ...file, trip: { ...file.trip, start: null } },
      { ...file, lines: undefined },
      { ...file, lines: [] },
      { ...file, lines: [line, { ...line, lineId: idAt(50) }] },
      { ...file, lines: [{ ...line, lineId: idAt(50) }] },
      { ...file, lines: [{ ...line, points: [] }] },
    ];
    for (const other of others) expect(read(other)).toEqual({ refused: 'invalid' });
  });

  it('refuses a file too large to be a trip', () => {
    const { text } = write(smallTrip());
    expect(tripFromFile(text.padEnd(10_000_000), context())).toHaveProperty('trip');
    expect(tripFromFile(text.padEnd(10_000_001), context())).toEqual({ refused: 'tooLarge' });
  });

  it('answers something for any JSON', () => {
    const { file } = write(smallTrip());
    fc.assert(
      fc.property(fc.jsonValue(), fc.constantFrom(...Object.keys(file.trip)), (value, field) => {
        for (const other of [value, { ...file, trip: value }, { ...file, lines: value }]) {
          expect(read(other)).toHaveProperty('refused');
        }
        const answer = read({ ...file, trip: { ...file.trip, [field]: value } });
        expect('refused' in answer || 'trip' in answer).toBe(true);
      }),
    );
  });
});
