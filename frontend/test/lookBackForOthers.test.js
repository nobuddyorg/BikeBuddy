import { describe, expect, it } from 'vitest';
import { lookBackWithoutHome, withoutDatesAhead } from '../src/lib/lookBackForOthers.js';
import { homesOf, lengthKm } from '../src/lib/hideHome.js';
import { distanceKm } from '../src/lib/earthDistance.js';

/** Due north from here, in steps of about a kilometre. */
const north = (lat, lon, count) =>
  Array.from({ length: count }, (_, index) => [lat + index / 100, lon]);
const LINE_OUT = north(50, 8, 40);
const LINE_ON = north(51, 9, 30);
const PLANNED_HOME = north(52, 8, 25);
const HOME = 'Vine Lane 5, Mainz';

const part = (id, changes) => ({
  ...{ id, kind: 'ridden', name: '', places: [], lines: [], figures: {}, date: '' },
  ...changes,
});
const TRIP = {
  kind: 'trip',
  name: 'Vosges',
  from: '2025-06-01',
  to: '2025-06-04',
  parts: [
    part('out', {
      name: `${HOME} – Colmar`,
      places: [HOME, 'Colmar'],
      lines: [LINE_OUT],
      figures: { km: 41, climbMetres: 900, plannedKm: 44 },
      date: '2025-06-01',
    }),
    part('rest', { kind: 'rest', name: 'Colmar', places: ['Colmar'], date: '2025-06-02' }),
    part('on', {
      name: 'Over the pass',
      lines: [LINE_ON],
      figures: { km: 30 },
      date: '2025-06-03',
    }),
    part('back', {
      kind: 'planned',
      name: `Colmar – ${HOME}`,
      places: ['Colmar', HOME],
      lines: [PLANNED_HOME],
      figures: { plannedKm: 25 },
      date: '2025-06-04',
    }),
  ],
  totals: { km: 71, climbMetres: 900, ridden: 2, planned: 1 },
  placesFromStart: [
    { name: HOME, km: 0 },
    { name: 'Colmar', km: 230 },
  ],
};
const track = (id, line) => ({ id, parts: [line] });
const ALL_LINES = [track('out', LINE_OUT), track('on', LINE_ON)];
const CIRCLE = { startWord: 'Start', radiusKm: 2, shift: 0.3 };
const hidden = (lookBack = TRIP, allLines = ALL_LINES) =>
  lookBackWithoutHome(lookBack, { allLines, ...CIRCLE });
const byId = ({ lookBack }, id) => lookBack.parts.find((each) => each.id === id);

describe('a look back without the home', () => {
  it('has lines that begin and end away from each end of a ride', () => {
    const shown = hidden();
    expect(shown.problem).toBe('');
    const points = shown.lookBack.parts.flatMap(({ lines }) => lines.flat());
    expect(points.length).toBeGreaterThan(60);
    const homes = homesOf([...ALL_LINES, track('back', PLANNED_HOME)]);
    for (const [lat, lon] of points) {
      const nearest = Math.min(...homes.map((home) => distanceKm(home, { lat, lon })));
      expect(nearest).toBeGreaterThan(1);
    }
  });

  it('tells only what can be measured on them', () => {
    const shown = hidden();
    const km = lengthKm(byId(shown, 'out').lines);
    expect(km).toBeLessThan(41);
    expect(byId(shown, 'out').figures).toEqual({ km });
    expect(byId(shown, 'back').figures).toEqual({
      plannedKm: lengthKm(byId(shown, 'back').lines),
    });
    expect(shown.lookBack.totals).toEqual({
      ...{ km: km + lengthKm(byId(shown, 'on').lines), ridden: 2, planned: 1 },
    });
  });

  it('says nothing of a line that is gone', () => {
    const near = part('near', { lines: [LINE_OUT.slice(0, 2)], figures: { km: 1 } });
    const shown = hidden({ ...TRIP, parts: [...TRIP.parts, near] });
    expect(byId(shown, 'near').lines).toEqual([]);
    expect(byId(shown, 'near').figures).toEqual({});
    const alone = hidden({ ...TRIP, parts: [near] });
    expect(alone.lookBack.totals).toEqual({ ridden: 2, planned: 1 });
  });

  it('keeps what is known of a ride without a line', () => {
    const noted = part('noted', { figures: { km: 12 } });
    const shown = hidden({ ...TRIP, parts: [noted] });
    expect(byId(shown, 'noted')).toEqual(noted);
    expect(shown.lookBack.totals).toEqual({ km: 12, ridden: 2, planned: 1 });
  });

  it('names nowhere the place a trip begins at', () => {
    const shown = hidden();
    expect(byId(shown, 'out')).toMatchObject({
      ...{ name: 'Start – Colmar', places: ['Start', 'Colmar'] },
    });
    expect(byId(shown, 'back').name).toBe('Colmar – Start');
    expect(byId(shown, 'rest').name).toBe('Colmar');
  });

  it('keeps the name the rider gave a day, and those of all other places', () => {
    const places = [HOME, 'Hotel, Colmar', 'Triberg'];
    const parts = [
      part('out', { name: places.join(' – '), places, lines: [LINE_OUT] }),
      part('on', { name: 'Over the pass', places, lines: [LINE_ON] }),
    ];
    const shown = hidden({ ...TRIP, parts });
    expect(byId(shown, 'out').name).toBe('Start – Hotel, Colmar – Triberg');
    expect(byId(shown, 'on').name).toBe('Over the pass');
  });

  it('names no other place within the circle either: the way back may end at the next door', () => {
    const next = 'Vine Lane 7, Mainz';
    const parts = [
      part('back', { name: `Colmar – ${next}`, places: ['Colmar', next], lines: [LINE_OUT] }),
    ];
    const namedAt = (km) => {
      const placesFromStart = [...TRIP.placesFromStart, { name: next, km }];
      return byId(hidden({ ...TRIP, parts, placesFromStart }), 'back').name;
    };
    expect(namedAt(0.1)).toBe('Colmar – Start');
    expect(namedAt(2)).toBe('Colmar – Start');
    expect(namedAt(2.1)).toBe(`Colmar – ${next}`);
  });

  it('keeps the first place where the start has no name', () => {
    const parts = [part('out', { name: 'Colmar', places: ['Colmar'], lines: [LINE_OUT] })];
    const placesFromStart = [{ name: 'Colmar', km: 230 }];
    expect(byId(hidden({ ...TRIP, placesFromStart, parts }), 'out').name).toBe('Colmar');
  });

  it('says "Start" once for two places beside each other', () => {
    const places = [HOME, 'Garage next door', 'Colmar'];
    const parts = [part('out', { name: places.join(' – '), places, lines: [LINE_OUT] })];
    const placesFromStart = [...TRIP.placesFromStart, { name: places[1], km: 0.2 }];
    expect(byId(hidden({ ...TRIP, parts, placesFromStart }), 'out').name).toBe('Start – Colmar');
  });

  it('has a day without a name if there is no other place', () => {
    const parts = [part('out', { name: HOME, places: [HOME], lines: [LINE_OUT] })];
    expect(byId(hidden({ ...TRIP, parts }), 'out')).toMatchObject({ name: '', places: [] });
  });

  it('does not call a planned route in a collection by its two ends, but as the rider named it', () => {
    const places = [HOME, 'Titisee', 'Trier'];
    const nameOf = (name) => {
      const parts = [part('out', { kind: 'planned', name, places, lines: [LINE_OUT] })];
      const collection = { ...TRIP, kind: 'collection', parts, placesFromStart: [] };
      return byId(hidden(collection), 'out').name;
    };
    expect(nameOf(`${HOME} – Trier`)).toBe('');
    expect(nameOf('Round trip Titisee')).toBe('Round trip Titisee');
  });

  it('is not to be passed on while a home may be unknown', () => {
    const unread = [...ALL_LINES, { id: 'unread', parts: [] }];
    expect(hidden(TRIP, unread)).toEqual({ lookBack: TRIP, problem: 'share.homeUnknown' });
  });
});

describe('the dates of a look back', () => {
  it('stay once it is over', () => {
    expect(withoutDatesAhead(TRIP, '2025-06-05')).toBe(TRIP);
    const undated = { ...TRIP, from: '', to: '' };
    expect(withoutDatesAhead(undated, '2025-06-05')).toBe(undated);
  });

  it('do not say how long a trip still goes', () => {
    const datesOn = (today) => {
      const { from, to, parts } = withoutDatesAhead(TRIP, today);
      return [from, to, parts.map(({ date }) => date)];
    };
    expect(datesOn('2025-06-04')).toEqual([
      ...['2025-06-01', '2025-06-03'],
      ['2025-06-01', '2025-06-02', '2025-06-03', ''],
    ]);
    // What is ridden is ridden, also this morning.
    expect(datesOn('2025-06-01')).toEqual([
      ...['2025-06-01', '2025-06-03'],
      ['2025-06-01', '', '2025-06-03', ''],
    ]);
  });

  it('are none if all of them lie ahead', () => {
    const planned = TRIP.parts.map((each) => ({ ...each, kind: 'planned' }));
    expect(withoutDatesAhead({ ...TRIP, parts: planned }, '2025-05-01')).toMatchObject({
      ...{ from: '', to: '' },
    });
  });
});
