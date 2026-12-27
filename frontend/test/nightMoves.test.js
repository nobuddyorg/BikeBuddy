import { describe, expect, it } from 'vitest';
import { roadKm } from '../src/lib/detour.js';
import {
  chosenNights,
  createNightWords,
  moveNight,
  nightChanges,
  nightOf,
  stayFrom,
} from '../src/lib/nightMoves.js';
import { applied, idMaker, outline, stayStates } from './trips.setup.js';
import { DAY_IDS, STAY_IDS, STOP_IDS, TRIP_BODY } from './trips.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const { C, T } = STAY_IDS;
const newId = idMaker(8);
const X = newId();
const [stayW, stayC, stayT] = TRIP_BODY.stays;
const positionOf = ({ lat, lon }) => ({ lat, lon });
const NORTH = { lat: 49.2, lon: 7.95 };
const INN = {
  name: 'Inn on the Pass, Valley',
  detail: 'Pass Road 3',
  ...NORTH,
  kind: 'pass',
  phone: '+33 1',
  website: 'https://inn.example/',
  checkInFromMinute: 900,
  checkInUntilMinute: 1200,
  checkOutUntilMinute: 600,
};
const withDay = (dayId, changes) => ({
  ...TRIP_BODY,
  days: TRIP_BODY.days.map((day) => (day.id === dayId ? { ...day, ...changes } : day)),
});
const withStay = (stayId, changes) => ({
  ...TRIP_BODY,
  stays: TRIP_BODY.stays.map((stay) => (stay.id === stayId ? { ...stay, ...changes } : stay)),
});
const stopAt = (stopId) =>
  TRIP_BODY.days.flatMap(({ stops }) => stops).find((s) => s.id === stopId);

describe('the nights a choice is about', () => {
  it('are all in a row, or one', () => {
    expect(chosenNights(TRIP_BODY, { dayId: d3, scope: 'run' })).toEqual([d2, d3, d4]);
    expect(chosenNights(TRIP_BODY, { dayId: d3, scope: 'one' })).toEqual([d3]);
  });
});

describe('a night', () => {
  it('lies between the last stop before and the first behind it', () => {
    expect(nightOf(TRIP_BODY, [d1])).toEqual({
      dayIds: [d1],
      at: positionOf(stayW),
      before: { dayId: d1, place: stopAt(STOP_IDS.a) },
      after: { dayId: d2, place: stopAt(STOP_IDS.b) },
    });
  });

  it('lies between the ends of the days where they have no stops', () => {
    expect(nightOf(TRIP_BODY, [d2, d3, d4])).toMatchObject({
      before: { dayId: d2, place: stopAt(STOP_IDS.c) },
      after: { dayId: d5, place: positionOf(stayT) },
    });
    expect(nightOf(TRIP_BODY, [d5]).before).toEqual({ dayId: d5, place: positionOf(stayC) });
  });

  it('has nothing behind it on the last day', () => {
    const night = nightOf(TRIP_BODY, [d6]);

    expect(night.before.dayId).toBe(d6);
    expect(night).not.toHaveProperty('after');
  });

  it('has no place while it is open, nor has a day that starts or ends there', () => {
    const open = withDay(d5, { end: { kind: 'open' } });

    expect(nightOf(open, [d5])).toEqual({
      dayIds: [d5],
      before: { dayId: d5, place: positionOf(stayC) },
      after: { dayId: d6, place: stopAt(STOP_IDS.f) },
    });
    const twoOpen = {
      ...open,
      days: open.days.map((day) => (day.id === d6 ? { ...day, stops: [] } : day)),
    };
    const lastOpen = {
      ...twoOpen,
      days: twoOpen.days.map((day) => (day.id === d6 ? { ...day, end: { kind: 'open' } } : day)),
    };
    expect(nightOf(lastOpen, [d5])).not.toHaveProperty('after');
    expect(nightOf(lastOpen, [d6])).toEqual({ dayIds: [d6] });
  });

  it('leaves out a day that keeps its line', () => {
    const before = withDay(d1, { stops: [], lineId: 'line' });
    const after = withDay(d2, { stops: [], lineId: 'line' });

    expect(nightOf(before, [d1])).not.toHaveProperty('before');
    expect(nightOf(before, [d1])).toHaveProperty('after');
    expect(nightOf(after, [d1])).not.toHaveProperty('after');
  });

  it('has nothing beside it once its day is gone or skipped', () => {
    expect(nightOf(TRIP_BODY, ['nobody'])).toEqual({ dayIds: ['nobody'] });
    expect(nightOf(withDay(d1, { skipped: true }), [d1])).toEqual({ dayIds: [d1] });
  });
});

describe('what the days beside a night change', () => {
  it('is how much longer or shorter they get', () => {
    const [before, after] = nightChanges(nightOf(TRIP_BODY, [d1]), NORTH);

    expect(before).toEqual({ dayId: d1, km: expect.any(Number), isWhole: false });
    expect(after).toEqual({ dayId: d2, km: expect.any(Number), isWhole: false });
    expect(before.km).toBeLessThan(0);
    expect(after.km).toBeGreaterThan(0);
  });

  it('is nothing at the same place', () => {
    expect(nightChanges(nightOf(TRIP_BODY, [d1]), stayW).map(({ km }) => km)).toEqual([0, 0]);
  });

  it('is all the way while the night was open', () => {
    const open = withDay(d1, { end: { kind: 'open' } });

    expect(nightChanges(nightOf(open, [d1]), NORTH)).toEqual([
      { dayId: d1, km: Math.round(roadKm(stopAt(STOP_IDS.a), NORTH)), isWhole: true },
      { dayId: d2, km: Math.round(roadKm(stopAt(STOP_IDS.b), NORTH)), isWhole: true },
    ]);
  });

  it('is nothing for a day that is not there', () => {
    const last = nightChanges(
      { dayIds: [d6], at: stayT, before: { dayId: d6, place: stayC } },
      NORTH,
    );

    expect(last.map(({ dayId }) => dayId)).toEqual([d6]);
    const first = nightChanges(
      { dayIds: [d1], at: stayW, after: { dayId: d2, place: stayC } },
      NORTH,
    );
    expect(first.map(({ dayId }) => dayId)).toEqual([d2]);
    expect(nightChanges({ dayIds: [d1] }, NORTH)).toEqual([]);
  });
});

describe('a place that was found', () => {
  it('becomes a hotel that is not booked, with what is known of it', () => {
    expect(stayFrom(INN, X)).toEqual({
      id: X,
      name: 'Inn on the Pass, Valley',
      address: 'Pass Road 3',
      ...NORTH,
      note: '',
      status: 'idea',
      phone: '+33 1',
      website: 'https://inn.example/',
      checkInFromMinute: 900,
      checkInUntilMinute: 1200,
      checkOutUntilMinute: 600,
    });
  });

  it('knows the country and the regions of what was found', () => {
    const area = { countryCode: 'FR', regionCodes: ['FR-68'] };

    expect(stayFrom({ ...NORTH, ...area }, X)).toMatchObject(area);
  });

  it('may be no more than a point on the map', () => {
    expect(stayFrom(NORTH, X)).toEqual({
      ...{ id: X, name: '', address: '', ...NORTH, note: '', status: 'idea' },
    });
  });

  it('has no longer texts than a trip takes', () => {
    const { name, address } = stayFrom(
      { ...NORTH, name: 'n'.repeat(300), detail: 'd'.repeat(300) },
      X,
    );

    expect([name.length, address.length]).toEqual([200, 200]);
  });
});

describe('sleeping elsewhere', () => {
  const move = (trip, choice) =>
    applied(trip, moveNight(trip, { place: INN, scope: 'run', newStayId: X, ...choice }));

  it('leaves a booking to be cancelled', () => {
    const trip = move(TRIP_BODY, { dayId: d1 });

    expect(outline(trip)[0]).toBe(`d1: a > ${X}`);
    expect(stayStates(trip)[0]).toBe('W toCancel');
  });

  it('is for all nights in a row or one of them', () => {
    expect(outline(move(TRIP_BODY, { dayId: d3 })).slice(1, 4)).toEqual([
      `d2: b c > ${X}`,
      `d3:  > ${X}`,
      `d4: e > ${X}`,
    ]);
    const one = move(TRIP_BODY, { dayId: d3, scope: 'one' });
    expect(outline(one).slice(1, 4)).toEqual(['d2: b c > C', `d3:  > ${X}`, 'd4: e > C']);
    expect(stayStates(one)).toContain('C booked');
  });

  it('moves a mere place, and keeps no trace of it', () => {
    const trip = move(TRIP_BODY, { dayId: d5 });

    expect(stayStates(trip)).toEqual(['W booked', 'C booked', 'T idea']);
    expect(trip.stays[2]).toEqual(stayFrom(INN, T));
  });

  it.each([
    ['a note', { note: 'Quiet rooms' }],
    ['a phone number', { phone: '+33 0' }],
    ['a link', { website: 'https://lake.example/' }],
    ['a price', { price: { amount: 80, currency: 'EUR' } }],
    ['a check-in time', { checkInFromMinute: 900 }],
    ['an end of check-in', { checkInUntilMinute: 1200 }],
    ['a check-out time', { checkOutUntilMinute: 600 }],
    ['nights', { bookedFrom: '2027-06-07', bookedNights: 1 }],
    ['another place in the morning', { wakeUpAt: { name: 'Port', lat: 48, lon: 8 } }],
  ])('keeps a hotel with %s as an alternative', (_what, details) => {
    expect(stayStates(move(withStay(T, details), { dayId: d5 }))).toContain(`T idea for ${X}`);
  });

  it('never forgets a booking, however little is known of it', () => {
    const trip = move(withStay(T, { status: 'booked' }), { dayId: d5 });

    expect(stayStates(trip)).toContain('T toCancel');
  });

  it('keeps a mere place where one sleeps on another night', () => {
    const twice = withDay(d1, { end: { kind: 'stay', stayId: T } });
    const trip = move(twice, { dayId: d5 });

    expect(outline(trip)[0]).toBe('d1: a > T');
    expect(outline(trip)[4]).toBe(`d5:  > ${X}`);
  });

  it('takes a hotel of the trip again, so that the nights there belong together', () => {
    const trip = move(TRIP_BODY, {
      dayId: d5,
      place: { ...stayC, name: 'As the search calls it' },
    });

    expect(outline(trip)[4]).toBe('d5:  > C');
    expect(trip.stays).toHaveLength(3);
    expect(trip.stays[1]).toEqual(stayC);
  });

  it.each([
    ['cancelled', withStay(C, { status: 'cancelled' }), stayC],
    ['north of it', TRIP_BODY, { ...stayC, lat: stayC.lat + 0.01 }],
    ['east of it', TRIP_BODY, { ...stayC, lon: stayC.lon + 0.01 }],
  ])('takes a new one instead of one that is %s', (_what, trip, place) => {
    expect(outline(move(trip, { dayId: d1, place }))[0]).toBe(`d1: a > ${X}`);
  });

  it('fills an open night', () => {
    const open = withDay(d1, { end: { kind: 'open' } });

    expect(outline(move(open, { dayId: d1 }))[0]).toBe(`d1: a > ${X}`);
  });

  it('is refused for a day that is gone', () => {
    expect(
      moveNight(TRIP_BODY, { dayId: 'nobody', place: INN, scope: 'run', newStayId: X }),
    ).toEqual({ refused: 'gone' });
  });
});

describe('the words for it', () => {
  const said = (trip, changes) => {
    const words = createNightWords({
      translate: (key, values) => `${key} ${values.number} ${values.change ?? ''}`.trim(),
      locale: 'en',
    });
    return words(trip, changes);
  };
  const change = (km, isWhole = false) => [{ dayId: d2, km, isWhole }];

  it('name the day and say longer or shorter', () => {
    expect(said(TRIP_BODY, [...change(12), ...change(-8)])).toEqual([
      'trip.dayChange 2 +12 km',
      'trip.dayChange 2 -8 km',
    ]);
  });

  it('say when hardly anything changes', () => {
    expect(said(TRIP_BODY, change(0))).toEqual(['trip.dayUnchanged 2']);
  });

  it('say how far it is where there was no night before', () => {
    expect(said(TRIP_BODY, [...change(120, true), ...change(0, true)])).toEqual([
      'trip.dayChange 2 120 km',
      'trip.dayChange 2 0 km',
    ]);
  });
});
