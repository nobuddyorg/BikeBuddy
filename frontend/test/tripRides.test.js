import { describe, it, expect } from 'vitest';

import { distanceKm } from '../src/lib/earthDistance.js';
import { daysFromRides } from '../src/lib/tripRides.js';
import { countingIds } from './smallTrip.js';

const KM_PER_DEGREE = 111.195;
/** A town so many kilometres north of the first. */
const at = (km, name = `Town ${km}`) => ({ name, lat: 40 + km / KM_PER_DEGREE, lon: 8 });
const ride = (...places) => ({ title: '', places });
const read = (rides, joined) => daysFromRides(rides, { newId: countingIds(), joined });
const placeEnd = (place) => ({ kind: 'place', ...place });

describe('daysFromRides', () => {
  it('starts each day where the one before ended', () => {
    const { start, days, ideas, notices } = read([
      { title: 'Out', places: [at(0), at(50), at(100)] },
      { title: 'Home', places: [at(100), at(0)] },
    ]);
    expect(start).toEqual(at(0));
    const stop = { id: expect.any(String), ...at(50) };
    expect(days).toEqual([
      { id: expect.any(String), title: 'Out', note: '', stops: [stop], end: placeEnd(at(100)) },
      { id: expect.any(String), title: 'Home', note: '', stops: [], end: { kind: 'start' } },
    ]);
    expect(new Set([days[0].id, days[1].id, days[0].stops[0].id]).size).toBe(3);
    expect([ideas, notices]).toEqual([[], []]);
  });

  it('goes to the place where a day starts elsewhere, and says how far it is', () => {
    const { days, notices } = read([ride(at(0), at(100)), ride(at(106), at(200))]);
    expect(days[1].stops).toMatchObject([at(106)]);
    expect(notices).toEqual([{ kind: 'startsElsewhere', dayId: days[1].id, km: 6 }]);
    const near = read([ride(at(0), at(100)), ride(at(104.9), at(200))]);
    expect(near.days[1].stops).toEqual([]);
    expect(near.notices).toEqual([]);
  });

  it('takes one place alone for the end of a day', () => {
    const { days, notices } = read([ride(at(0), at(100)), ride(at(200))]);
    expect(days[1]).toMatchObject({ stops: [], end: placeEnd(at(200)) });
    expect(notices).toEqual([]);
  });

  it('sleeps where it slept before, whatever the place is called there', () => {
    const { days } = read([
      ride(at(0), at(100)),
      { ...ride(at(100, 'Rest')), isRest: true },
      { ...ride(), isRest: true },
      ride(at(100), at(0.2, 'Home')),
    ]);
    expect(days.map(({ end }) => end)).toEqual([
      placeEnd(at(100)),
      placeEnd(at(100)),
      placeEnd(at(100)),
      { kind: 'start' },
    ]);
    expect(read([ride(at(0), at(100)), ride(at(100.2, 'Other'))]).days[1].end).toEqual(
      placeEnd(at(100)),
    );
    expect(read([ride(at(0), at(100)), ride(at(50), at(100.4))]).days[1].end).toEqual(
      placeEnd(at(100.4)),
    );
    expect(read([ride(at(0), at(0.4))]).days[0].end).toEqual(placeEnd(at(0.4)));
    expect(read([ride(at(0), at(40), at(0.2))]).days[0].end).toEqual({ kind: 'start' });
  });

  it('is near up to 5 km, and at the same door up to 250 m', () => {
    const [start, doorstep, village] = [0, 0.0022483040147968265, 0.04496608029593653].map(
      (lat) => ({
        name: `${lat}`,
        lat,
        lon: 0,
      }),
    );
    expect(distanceKm(start, doorstep)).toBe(0.25);
    expect(distanceKm(start, village)).toBe(5);
    expect(read([ride(start, village, doorstep)]).days[0].end).toEqual({ kind: 'start' });
    const joined = { start, reached: { place: start, end: { kind: 'start' } } };
    expect(read([ride(village, at(200))], joined).notices).toEqual([]);
  });

  it('leaves the night open where nothing says it, and starts anew behind it', () => {
    const { days, notices } = read([ride(at(0), at(100)), ride(), ride(at(150), at(200))]);
    expect(days[1].end).toEqual({ kind: 'open' });
    expect(days[2]).toMatchObject({ stops: [at(150)], end: placeEnd(at(200)) });
    expect(notices).toEqual([]);
    expect(read([ride(at(0), at(100)), ride(), ride(at(200))]).days[2]).toMatchObject({
      stops: [],
      end: placeEnd(at(200)),
    });
  });

  it('moves stops a day has no room for to the ideas', () => {
    const places = Array.from({ length: 13 }, (_, index) => at(index * 10));
    places[9] = { lat: 41, lon: 8 };
    const { days, ideas, notices } = read([ride(...places)]);
    expect(days[0].stops).toHaveLength(8);
    expect(days[0].end).toEqual(placeEnd(at(120)));
    expect(ideas).toEqual([
      { id: expect.any(String), name: '41, 8', note: '', lat: 41, lon: 8 },
      { id: expect.any(String), note: '', ...at(100) },
      { id: expect.any(String), note: '', ...at(110) },
    ]);
    expect(notices).toEqual([{ kind: 'stopsToIdeas', dayId: days[0].id, count: 3 }]);
  });

  it('keeps the settings of a day, and no stops where its line is kept', () => {
    const settings = { motorwayKm: 50, curvy: true };
    expect(read([{ ...ride(at(0), at(9)), settings }]).days[0]).toMatchObject(settings);
    const [day] = read([{ ...ride(at(0), at(5), at(9)), settings: { lineId: 'x' } }]).days;
    expect(day).toMatchObject({ lineId: 'x', stops: [], end: placeEnd(at(9)) });
  });

  it('keeps what a stop is, and nothing else of it', () => {
    const [first, other] = [at(5), at(6)];
    const [{ stops }] = read([
      ride(at(0), { ...first, through: true, kind: 'town' }, { lat: other.lat, lon: 8 }, at(9)),
    ]).days;
    expect(stops).toEqual([
      { id: expect.any(String), ...first, through: true },
      { id: expect.any(String), name: '', lat: other.lat, lon: 8 },
    ]);
  });

  it('writes a title too long for a day into its note', () => {
    const titled = (length) => read([{ ...ride(at(0), at(9)), title: 'x'.repeat(length) }]).days[0];
    expect(titled(200)).toMatchObject({ title: 'x'.repeat(200), note: '' });
    expect(titled(201)).toMatchObject({ title: 'x'.repeat(200), note: 'x'.repeat(201) });
    expect(titled(3000).note).toHaveLength(2000);
  });

  it('goes on from where a trip already is', () => {
    const joined = {
      start: at(0),
      reached: { place: at(100), end: { kind: 'stay', stayId: 's' } },
    };
    const { start, days, notices } = read(
      [{ ...ride(), isRest: true }, ride(at(150), at(0))],
      joined,
    );
    expect(start).toEqual(at(0));
    expect(days[0].end).toEqual({ kind: 'stay', stayId: 's' });
    expect(days[1]).toMatchObject({ stops: [at(150)], end: { kind: 'start' } });
    expect(notices).toEqual([{ kind: 'startsElsewhere', dayId: days[1].id, km: 50 }]);
  });

  it('leads a round trip back to the hotel it is ridden from', () => {
    const hotel = { kind: 'stay', stayId: 's' };
    const joined = { start: at(0), reached: { place: at(100), end: hotel } };
    const [round, onwards] = read(
      [ride(at(102), at(130), at(150), at(102.2)), ride(at(100), at(150), at(102.5))],
      joined,
    ).days;
    expect(round).toMatchObject({ stops: [at(130), at(150)], end: hotel });
    expect(onwards.end).toEqual(placeEnd(at(102.5)));
    // From farther away it is a way there, and the file says where it ends.
    expect(read([ride(at(110), at(150), at(110))], joined).days[0]).toMatchObject({
      stops: [at(110), at(150)],
      end: placeEnd(at(110)),
    });
  });

  it('refuses a trip without a place', () => {
    const joined = { start: at(0), reached: { place: at(0), end: { kind: 'start' } } };
    expect(read([])).toEqual({ refused: 'noPlace' });
    expect(read([ride(), ride(at(0), at(1))])).toEqual({ refused: 'noPlace' });
    expect(read([], joined)).toEqual({ refused: 'noPlace' });
  });

  it('refuses more than 42 days, or more than 28 with a route', () => {
    const rest = { ...ride(at(0)), isRest: true };
    const there = ride(at(0), at(100));
    const loop = ride(at(0), at(50), at(0));
    const line = { ...ride(at(0), at(0)), settings: { lineId: 'x' } };
    const days = (count, day) => Array(count).fill(day);
    const refused = { refused: 'tooManyDays' };
    const outAndHome = Array.from({ length: 30 }, (_, index) =>
      index % 2 ? ride(at(100), at(0)) : there,
    );
    expect(read(outAndHome.slice(0, 28)).days).toHaveLength(28);
    expect(read(outAndHome.slice(0, 29))).toEqual(refused);
    expect(read(days(42, rest)).days).toHaveLength(42);
    expect(read(days(43, rest))).toEqual(refused);
    for (const ridden of [loop, line]) {
      expect(read([...days(28, ridden), ...days(14, rest)]).days).toHaveLength(42);
      expect(read(days(29, ridden))).toEqual(refused);
    }
    const stay = { ...ride(at(100)), isRest: true };
    expect(read([...days(28, there), stay]).days).toHaveLength(29);
    // Without a night nobody knows a way.
    expect(read([...days(28, loop), ride(), ride(at(0), at(100))]).days).toHaveLength(30);
  });
});
