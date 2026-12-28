import { describe, it, expect } from 'vitest';
import {
  activeDays,
  avoidedOn,
  dayColours,
  dayDates,
  dayEnds,
  dayKind,
  dayNumbers,
  inheritedSettings,
  isBeforeTheEnd,
  nightsAt,
  restDayIds,
  routedDays,
  runDayIds,
} from '../src/lib/tripDays.js';
import { LINE_COLOURS } from '../src/lib/lineColours.js';
import { DAY_IDS, STAY_IDS, STOP_IDS, TRIP_BODY, TRIP_DAYS, TRIP_LINE_ID } from './trips.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const { W, C, T } = STAY_IDS;
const COLMAR = { lat: 48.0794, lon: 7.3585 };
const HARBOUR = { name: 'Harbour', lat: 43.1, lon: 5.9 };

/** The example with other values on some days. */
const withDays = (changes, trip = TRIP_BODY) => ({
  ...trip,
  days: trip.days.map((day) => ({ ...day, ...changes[day.id] })),
});
const withStay = (stayId, changes) => ({
  ...TRIP_BODY,
  stays: TRIP_BODY.stays.map((stay) => (stay.id === stayId ? { ...stay, ...changes } : stay)),
});
const kinds = (trip) => trip.days.map(({ id }) => dayKind(trip, id));
const endsOf = (trip, dayId) => dayEnds(trip).find((ends) => ends.dayId === dayId);

describe('the example', () => {
  it('reads as both sides have agreed', () => {
    const dates = dayDates(TRIP_BODY);
    const read = dayEnds(TRIP_BODY).map(({ dayId, from, to }) => ({
      dayId,
      kind: dayKind(TRIP_BODY, dayId),
      date: dates.get(dayId),
      from,
      to,
    }));

    expect(read).toEqual(
      TRIP_DAYS.map(({ dayId, kind, date, from, to }) => ({ dayId, kind, date, from, to })),
    );
  });

  it('gives a colour to days with a route only', () => {
    const colours = dayColours(TRIP_BODY);

    expect([...colours.keys()]).toEqual([d1, d2, d4, d5, d6]);
    expect(colours.get(d4)).toEqual({ colour: LINE_COLOURS[2], dashed: false });
    expect(routedDays(TRIP_BODY).map(({ id }) => id)).toEqual([d1, d2, d4, d5, d6]);
  });

  it('numbers the days as the calendar does', () => {
    expect([...dayNumbers(TRIP_BODY)]).toEqual(
      [d1, d2, d3, d4, d5, d6].map((id, i) => [id, i + 1]),
    );
  });

  it('has three nights in Colmar', () => {
    expect(nightsAt(TRIP_BODY)).toEqual([
      { stayId: W, dayIds: [d1], arrives: '2027-06-03', nights: 1 },
      { stayId: C, dayIds: [d2, d3, d4], arrives: '2027-06-04', nights: 3 },
      { stayId: T, dayIds: [d5], arrives: '2027-06-07', nights: 1 },
    ]);
    expect(runDayIds(TRIP_BODY, d4)).toEqual([d2, d3, d4]);
    expect(runDayIds(TRIP_BODY, d6)).toEqual([d6]);
    expect(restDayIds(TRIP_BODY, d2)).toEqual([d3]);
    expect(restDayIds(TRIP_BODY, d1)).toEqual([]);
  });
});

describe('a skipped day', () => {
  const trip = withDays({ [d2]: { skipped: true } });

  it('belongs to no nights in a row', () => {
    expect(runDayIds(trip, d2)).toEqual([d2]);
  });

  it('has no date, no kind and no place in the chain', () => {
    expect(activeDays(trip).map(({ id }) => id)).toEqual([d1, d3, d4, d5, d6]);
    expect(dayKind(trip, d2)).toBe('');
    expect(dayDates(trip).has(d2)).toBe(false);
    expect(dayNumbers(trip).get(d3)).toBe(2);
  });

  it('makes the rest day after it a ride', () => {
    expect(dayKind(trip, d3)).toBe('ride');
    expect(dayDates(trip).get(d3)).toBe('2027-06-04');
    expect(endsOf(trip, d3)).toEqual({ dayId: d3, from: TRIP_DAYS[0].to, to: COLMAR });
  });
});

describe('a night that is open', () => {
  it('leaves open the day before and the day after', () => {
    const trip = withDays({ [d1]: { end: { kind: 'open' } }, [d2]: { end: { kind: 'open' } } });

    expect(kinds(trip)).toEqual(['open', 'open', 'open', 'loop', 'ride', 'ride']);
    expect(endsOf(trip, d2)).toEqual({ dayId: d2, from: { unknown: true }, to: { unknown: true } });
    expect(nightsAt(trip).map(({ dayIds }) => dayIds)).toEqual([[d3, d4], [d5]]);
  });

  it('does not count towards the stay before', () => {
    const open = { end: { kind: 'open' } };

    expect(nightsAt(withDays({ [d3]: open, [d4]: open }))).toHaveLength(3);
  });
});

describe('where a day ends', () => {
  it('may be a place without a stay, or home for a night', () => {
    const trip = withDays({
      [d1]: { end: { kind: 'place', ...HARBOUR } },
      [d2]: { end: { kind: 'start' } },
      [d3]: { end: { kind: 'start' } },
    });

    expect(endsOf(trip, d2)).toEqual({ dayId: d2, from: HARBOUR, to: TRIP_BODY.start });
    expect(kinds(trip).slice(0, 4)).toEqual(['ride', 'ride', 'rest', 'ride']);
    expect(nightsAt(trip)).toHaveLength(2);
  });

  it('keeps days of rest at home with the day that leads there, but no ride from home', () => {
    const home = { end: { kind: 'start' }, stops: [] };
    const trip = withDays({ [d1]: home, [d2]: home, [d3]: home, [d4]: { end: home.end } });

    expect(kinds(trip).slice(0, 4)).toEqual(['rest', 'rest', 'rest', 'loop']);
    expect(runDayIds(trip, d2)).toEqual([d1, d2, d3]);
    expect(runDayIds(trip, d4)).toEqual([d4]);
    const lined = withDays({ [d2]: home, [d3]: { ...home, lineId: TRIP_LINE_ID } });
    expect(runDayIds(lined, d2)).toEqual([d2]);
    expect(runDayIds(withDays({ [d2]: { end: { kind: 'open' } }, [d3]: home }), d3)).toEqual([d3]);
  });

  it('makes one run of nights at a place too, but not of days that lead home', () => {
    const inn = { end: { kind: 'place', ...HARBOUR } };
    const trip = withDays({ [d1]: inn, [d2]: inn, [d3]: inn, [d5]: { end: { kind: 'start' } } });

    for (const dayId of [d1, d2, d3]) expect(runDayIds(trip, dayId)).toEqual([d1, d2, d3]);
    expect(restDayIds(trip, d1)).toEqual([d3]);
    expect([d5, d6].map((dayId) => runDayIds(trip, dayId))).toEqual([[d5], [d6]]);
    for (const elsewhere of [{ lat: 43.2 }, { lon: 5.8 }]) {
      const next = { end: { ...inn.end, ...elsewhere } };
      expect(runDayIds(withDays({ [d1]: inn, [d2]: next }), d1)).toEqual([d1]);
    }
  });

  it('is the same place at the same coordinates, whatever they are called', () => {
    const at = (position) =>
      withDays({ [d1]: { stops: [], end: { kind: 'place', name: 'x', ...position } } });
    const { lat, lon } = TRIP_BODY.start;

    expect(dayKind(at({ lat, lon }), d1)).toBe('rest');
    expect(dayKind(at({ lat, lon: 1 }), d1)).toBe('ride');
    expect(dayKind(at({ lat: 1, lon }), d1)).toBe('ride');
  });

  it('comes twice for a stay used in two runs', () => {
    const trip = withDays({ [d5]: { end: { kind: 'stay', stayId: W } } });

    expect(nightsAt(trip).map(({ stayId, arrives }) => [stayId, arrives])).toEqual([
      [W, '2027-06-03'],
      [C, '2027-06-04'],
      [W, '2027-06-07'],
    ]);
  });
});

describe('a night ferry', () => {
  it('lets the next day start where it arrives', () => {
    const trip = withStay(W, { wakeUpAt: HARBOUR });

    expect(endsOf(trip, d1).to).toEqual(TRIP_DAYS[0].to);
    expect(endsOf(trip, d2).from).toEqual(HARBOUR);
  });

  it('is where it was as long as the rider stays', () => {
    const trip = withStay(C, { wakeUpAt: HARBOUR });

    expect(kinds(trip)).toEqual(['ride', 'ride', 'rest', 'loop', 'ride', 'ride']);
    expect(endsOf(trip, d5).from).toEqual(HARBOUR);
  });
});

describe('a day with an exact line', () => {
  const line = { lineId: TRIP_LINE_ID, stops: [] };

  it('is a ride also where an end is open, and a loop at the same stay', () => {
    const trip = withDays({ [d1]: { ...line, end: { kind: 'open' } }, [d2]: line, [d3]: line });

    expect(kinds(trip).slice(0, 3)).toEqual(['ride', 'ride', 'loop']);
  });
});

describe('dates', () => {
  it('are missing as long as the trip has none', () => {
    const trip = { ...TRIP_BODY };
    delete trip.startDate;

    expect(dayDates(trip).size).toBe(0);
    expect(nightsAt(trip)[0]).toEqual({ stayId: W, dayIds: [d1], arrives: '', nights: 1 });
  });
});

describe('what a day inherits', () => {
  const always = {
    departMinute: 540,
    breakMinutes: 20,
    curvy: false,
    avoidTolls: false,
    avoidFerries: false,
    avoid: [],
    transfer: false,
    optional: false,
    skipped: false,
  };

  it.each([
    ['the first', d1, { motorwayKm: 20, motorwayAt: 'start' }],
    ['one between', d4, { motorwayKm: 0, motorwayAt: 'start' }],
    ['the last', d6, { motorwayKm: 20, motorwayAt: 'end' }],
    ['a rest day', d3, {}],
  ])('%s', (_name, dayId, motorway) => {
    expect(inheritedSettings(TRIP_BODY, dayId)).toEqual({ ...always, ...motorway });
  });

  it('the only one: the motorway at both ends', () => {
    const trip = { ...TRIP_BODY, days: TRIP_BODY.days.slice(0, 1) };

    expect(inheritedSettings(trip, d1)).toEqual({ ...always, motorwayKm: 20, motorwayAt: 'both' });
  });
});

it('what a day avoids is its own wish, or else that of the trip', () => {
  const avoided = (day, defaults) => {
    const trip = withDays({ [d2]: day });
    return avoidedOn({ ...trip, defaults: { ...trip.defaults, ...defaults } }, d2);
  };
  const both = { avoidTolls: true, avoidFerries: true };

  expect(avoided({}, {})).toEqual({ avoidTolls: false, avoidFerries: false });
  expect(avoided({}, both)).toEqual(both);
  expect(avoided({ avoidTolls: false }, both)).toEqual({ avoidTolls: false, avoidFerries: true });
  expect(avoided({ avoidFerries: true }, {})).toEqual({ avoidTolls: false, avoidFerries: true });
});

it.each([
  ['a stop still ahead', d2, 1, true],
  ['every stop done', d2, 2, false],
  ['no stop at all', d5, 0, false],
  ['a loop, which leads back to its hotel', d4, 1, true],
  ['the way home', d6, 1, true],
  ['a day that is not there', 'nobody', 0, false],
])('a night splits the day or not: %s', (_name, dayId, leg, expected) => {
  expect(isBeforeTheEnd(TRIP_BODY, { dayId, leg })).toBe(expected);
});

it('a loop needs a stop', () => {
  const trip = withDays({ [d3]: { stops: [{ id: STOP_IDS.a, name: 'a', lat: 1, lon: 1 }] } });

  expect(dayKind(trip, d3)).toBe('loop');
  expect(dayKind(trip, 'nobody')).toBe('');
});
