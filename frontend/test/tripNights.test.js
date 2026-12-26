import { describe, it, expect } from 'vitest';
import {
  addStay,
  chooseAlternative,
  editStay,
  removeStay,
  setEnd,
  setNight,
} from '../src/lib/tripChanges.js';
import { applied, expectSkipped, idMaker, outline, stayStates } from './trips.setup.js';
import { DAY_IDS, STAY_IDS, TRIP_BODY } from './trips.js';

const { d1, d2, d3, d4, d5 } = DAY_IDS;
const { W, C, T } = STAY_IDS;
const newId = idMaker();
const [X, Y, Z] = [newId(), newId(), newId()];
const stay = (id, changes = {}) => ({
  ...{ id, name: `Hotel ${id.at(-1)}`, address: '', lat: 48.9, lon: 7.9, note: '', status: 'idea' },
  ...changes,
});
const withStays = (...stays) => ({ ...TRIP_BODY, stays: [...TRIP_BODY.stays, ...stays] });
const nightAt = (stayId) => ({ kind: 'stay', stayId });
const at = (trip, stayId) => trip.stays.find(({ id }) => id === stayId);
const gone = { refused: 'gone' };
const OPEN = { kind: 'open' };

describe('another hotel', () => {
  it('for one night: the booking is still to cancel, the next day starts there', () => {
    const trip = applied(
      TRIP_BODY,
      setNight(TRIP_BODY, { dayId: d1, stay: stay(X), scope: 'run' }),
    );

    expect(outline(trip).slice(0, 2)).toEqual([`d1: a > ${X}`, 'd2: b c > C']);
    expect(stayStates(trip)).toEqual(['W toCancel', 'C booked', 'T idea', `${X} idea`]);
  });

  it('for all nights in a row or only one of them', () => {
    const all = applied(TRIP_BODY, setNight(TRIP_BODY, { dayId: d3, stay: stay(X), scope: 'run' }));
    const one = applied(TRIP_BODY, setNight(TRIP_BODY, { dayId: d3, stay: stay(X), scope: 'one' }));

    expect(outline(all).slice(1, 4)).toEqual([`d2: b c > ${X}`, `d3:  > ${X}`, `d4: e > ${X}`]);
    expect(outline(one).slice(1, 4)).toEqual(['d2: b c > C', `d3:  > ${X}`, 'd4: e > C']);
    expect(stayStates(all)[1]).toBe('C toCancel');
    expect(stayStates(one)[1]).toBe('C booked');
  });

  it('keeps an idea as an alternative to the new one', () => {
    const trip = applied(
      TRIP_BODY,
      setNight(TRIP_BODY, { dayId: d5, stay: stay(X), scope: 'run' }),
    );

    expect(stayStates(trip)).toEqual(['W booked', 'C booked', `T idea for ${X}`, `${X} idea`]);
  });

  it('may be one of the trip, whose booking counts again', () => {
    const cancelled = applied(TRIP_BODY, setEnd(TRIP_BODY, { dayId: d1, end: OPEN, scope: 'one' }));
    const again = applied(cancelled, {
      ...setNight(cancelled, { dayId: d1, stay: at(cancelled, W), scope: 'one' }),
      // As the browser may have kept it: the trip's own is the newer one.
      stay: stay(W, { name: 'Old' }),
    });

    expect(stayStates(cancelled)[0]).toBe('W toCancel');
    expect(again).toEqual(TRIP_BODY);
  });

  it('comes back with the night if another device has removed it', () => {
    const trip = withStays(stay(X));
    const operation = setNight(trip, { dayId: d1, stay: stay(X), scope: 'one' });

    expect(outline(applied(TRIP_BODY, operation))[0]).toBe(`d1: a > ${X}`);
  });

  it('is skipped without a day left or a stay to sleep at', () => {
    const night = { kind: 'setNight', dayIds: [d1, 'nobody'], end: nightAt(X), stay: stay(X) };
    const withoutStay = { kind: 'setNight', dayIds: [d1], end: nightAt(X) };

    expect(outline(applied(TRIP_BODY, night))[0]).toBe(`d1: a > ${X}`);
    expect(setNight(TRIP_BODY, { dayId: 'nobody', stay: stay(X), scope: 'run' })).toEqual(gone);
    expectSkipped(TRIP_BODY, { ...night, dayIds: ['nobody'] });
    expectSkipped(TRIP_BODY, withoutStay);
    expectSkipped(TRIP_BODY, { ...night, stay: stay(Y) });
  });

  it('is told from the one there is', () => {
    expect(setNight(TRIP_BODY, { dayId: d1, stay: at(TRIP_BODY, W), scope: 'run' })).toEqual({
      refused: 'nothingToDo',
    });
  });
});

describe('an end that is no hotel', () => {
  it('gets one for all its nights in a row, as an itinerary is read with a rest day', () => {
    const place = { kind: 'place', name: 'Colmar', lat: 48.08, lon: 7.36 };
    const read = applied(TRIP_BODY, setEnd(TRIP_BODY, { dayId: d2, end: place, scope: 'run' }));
    const booked = applied(read, setNight(read, { dayId: d2, stay: stay(X), scope: 'run' }));

    expect(outline(booked).slice(1, 4)).toEqual([`d2: b c > ${X}`, `d3:  > ${X}`, `d4: e > ${X}`]);
  });

  it('leaves the booking to cancel, and an idea as no alternative to anything', () => {
    const place = { kind: 'place', name: 'Camp', lat: 48, lon: 8 };
    const camp = applied(TRIP_BODY, setEnd(TRIP_BODY, { dayId: d2, end: place, scope: 'run' }));
    const open = applied(camp, setEnd(camp, { dayId: d5, end: OPEN, scope: 'run' }));

    expect(outline(open).slice(1, 5)).toEqual([
      'd2: b c > place',
      'd3:  > place',
      'd4: e > place',
      'd5:  > open',
    ]);
    expect(stayStates(open)).toEqual(['W booked', 'C toCancel', 'T idea']);
  });

  it('makes no alternatives when a night that was open gets its hotel', () => {
    const open = applied(TRIP_BODY, setEnd(TRIP_BODY, { dayId: d1, end: OPEN, scope: 'one' }));
    const trip = { ...open, stays: [...open.stays, stay(Y)] };
    const chosen = applied(trip, setNight(trip, { dayId: d1, stay: stay(X), scope: 'one' }));

    expect(stayStates(chosen)).toEqual([
      ...['W toCancel', 'C booked', 'T idea', `${Y} idea`, `${X} idea`],
    ]);
  });
});

describe('alternatives', () => {
  it('change places with the hotel they are for, and the others follow', () => {
    const trip = withStays(stay(X, { alternativeTo: T }), stay(Y, { alternativeTo: T }));
    const chosen = applied(trip, chooseAlternative(trip, { stayId: X }));
    const back = applied(chosen, chooseAlternative(chosen, { stayId: T }));

    expect(outline(chosen)[4]).toBe(`d5:  > ${X}`);
    expect(stayStates(chosen).slice(2)).toEqual([
      `T idea for ${X}`,
      `${X} idea`,
      `${Y} idea for ${X}`,
    ]);
    expect(stayStates(back)).toEqual(stayStates(trip));
  });

  it('follow also where the hotel they were for was booked', () => {
    const trip = withStays(stay(X, { alternativeTo: C }), stay(Y, { alternativeTo: C }));
    const chosen = applied(trip, chooseAlternative(trip, { stayId: X }));

    expect(outline(chosen).slice(1, 4)).toEqual([`d2: b c > ${X}`, `d3:  > ${X}`, `d4: e > ${X}`]);
    expect(stayStates(chosen).slice(1)).toEqual([
      ...['C toCancel', 'T idea', `${X} idea`, `${Y} idea for ${X}`],
    ]);
  });

  it('stay with their hotel while somebody still sleeps there', () => {
    const trip = withStays(stay(X, { alternativeTo: C }));
    const one = applied(trip, setNight(trip, { dayId: d4, stay: stay(Y), scope: 'one' }));

    expect(stayStates(one).slice(3)).toEqual([`${X} idea for C`, `${Y} idea`]);
  });

  it('are no stays that were cancelled', () => {
    const cancelled = withStays(stay(X, { status: 'cancelled' }));
    const trip = {
      ...cancelled,
      days: cancelled.days.with(0, { ...cancelled.days[0], end: nightAt(X) }),
    };
    const other = applied(trip, setNight(trip, { dayId: d1, stay: stay(Y), scope: 'one' }));

    expect(stayStates(other).slice(3)).toEqual([`${X} cancelled`, `${Y} idea`]);
  });

  it('are refused where there is nothing to change', () => {
    const operation = { kind: 'chooseAlternative', stayId: X, insteadOf: T };

    expect(chooseAlternative(TRIP_BODY, { stayId: T })).toEqual({ refused: 'nothingToDo' });
    expect(chooseAlternative(TRIP_BODY, { stayId: X })).toEqual(gone);
    expectSkipped(TRIP_BODY, operation);
    expectSkipped(withStays(stay(X)), { ...operation, insteadOf: Y });
  });

  it('are never for one that is an alternative itself', () => {
    const trip = withStays(stay(X, { alternativeTo: T }));
    const more = applied(trip, addStay(trip, { stay: stay(Y, { alternativeTo: X }) }));

    expect(stayStates(more).at(-1)).toBe(`${Y} idea for T`);
    const moved = applied(more, {
      ...{ kind: 'changeStay', stayId: Y },
      changes: { alternativeTo: C },
    });
    expect(stayStates(moved).at(-1)).toBe(`${Y} idea for C`);
  });

  it('take their own alternatives along when they become one', () => {
    const trip = withStays(stay(X), stay(Y, { alternativeTo: X }));
    const operation = { kind: 'changeStay', stayId: X, changes: { alternativeTo: T } };

    expect(stayStates(applied(trip, operation)).slice(3)).toEqual([
      `${X} idea for T`,
      `${Y} idea for T`,
    ]);
  });

  it('are not for each other, nor for a stay that is gone or they are themselves', () => {
    const trip = withStays(stay(X), stay(Y, { alternativeTo: X }));
    const changed = (stayId, alternativeTo) =>
      applied(trip, { kind: 'changeStay', stayId, changes: { note: 'n', alternativeTo } });

    expect(stayStates(changed(X, Y)).slice(3)).toEqual([`${X} idea`, `${Y} idea for ${X}`]);
    expect(at(changed(X, Y), X).note).toBe('n');
    expect(stayStates(changed(X, X))).toEqual(stayStates(trip));
    expect(stayStates(changed(X, Z))).toEqual(stayStates(trip));
    const own = applied(trip, { kind: 'addStay', stay: stay(Z, { alternativeTo: Z }) });
    expect(stayStates(own).at(-1)).toBe(`${Z} idea`);
  });

  it('are none while somebody sleeps there', () => {
    const operation = { kind: 'changeStay', stayId: T, changes: { alternativeTo: C } };

    expect(applied(TRIP_BODY, operation)).toEqual(TRIP_BODY);
  });
});

describe('a stay', () => {
  it('is added once', () => {
    const trip = applied(TRIP_BODY, addStay(TRIP_BODY, { stay: stay(X, { alternativeTo: W }) }));

    expect(stayStates(trip).at(-1)).toBe(`${X} idea for W`);
    expect(applied(trip, { kind: 'addStay', stay: stay(X, { name: 'Old' }) })).toEqual(trip);
  });

  it('goes when nobody sleeps there, and what was an alternative to it stands alone', () => {
    const trip = withStays(stay(X), stay(Y, { alternativeTo: X }));

    expect(stayStates(applied(trip, removeStay(trip, { stayId: X })))).toEqual([
      ...['W booked', 'C booked', 'T idea', `${Y} idea`],
    ]);
    expect(removeStay(trip, { stayId: W })).toEqual({ refused: 'sleptAt' });
    expect(removeStay(TRIP_BODY, { stayId: X })).toEqual(gone);
    expectSkipped(TRIP_BODY, { kind: 'removeStay', stayId: W });
  });

  it('is still slept at on a day that is only skipped', () => {
    const skipped = applied(TRIP_BODY, {
      ...{ kind: 'changeDay', dayId: d1 },
      changes: { skipped: true },
    });

    expect(stayStates(skipped)[0]).toBe('W booked');
    expect(removeStay(skipped, { stayId: W })).toEqual({ refused: 'sleptAt' });
  });

  it('takes changes, and loses them again', () => {
    const noted = applied(
      TRIP_BODY,
      editStay(TRIP_BODY, { stayId: W, changes: { note: 'Ring twice' }, newStayId: X }),
    );
    const edit = { stayId: W, changes: {}, unset: ['phone', 'price'], newStayId: X };

    expect(at(noted, W)).toEqual({ ...at(TRIP_BODY, W), note: 'Ring twice' });
    expect(editStay(TRIP_BODY, edit)).toMatchObject({ kind: 'changeStay', unset: edit.unset });
    expect(
      'price' in applied(noted, { kind: 'changeStay', stayId: W, unset: ['price'] }).stays[0],
    ).toBe(false);
    expect(editStay(TRIP_BODY, { ...edit, stayId: Y })).toEqual(gone);
    expectSkipped(TRIP_BODY, { kind: 'changeStay', stayId: Y, changes: { note: 'x' } });
  });

  it('loses a booking of which another device has taken back one half', () => {
    const half = (field) =>
      at(applied(TRIP_BODY, { kind: 'changeStay', stayId: C, unset: [field] }), C);
    const { bookedFrom, bookedNights, ...unbooked } = at(TRIP_BODY, C);

    expect([bookedFrom, bookedNights]).toHaveLength(2);
    expect(half('bookedFrom')).toEqual(unbooked);
    expect(half('bookedNights')).toEqual(unbooked);
  });
});

describe('a hotel moved to another address', () => {
  const place = { name: 'Inn', address: 'Street 1', lat: 49, lon: 7.9 };
  const moved = (trip, stayId, changes = place) =>
    applied(trip, editStay(trip, { stayId, changes, newStayId: X }));

  it('stays the same one as long as it is an idea', () => {
    expect(at(moved(TRIP_BODY, T), T)).toEqual({ ...at(TRIP_BODY, T), ...place });
  });

  it('is a new one for all its nights when it was booked', () => {
    const trip = moved(TRIP_BODY, C);

    expect(outline(trip).slice(1, 4)).toEqual([`d2: b c > ${X}`, `d3:  > ${X}`, `d4: e > ${X}`]);
    expect(at(trip, X)).toEqual({ id: X, ...place, note: '', status: 'idea' });
    expect(at(trip, C)).toEqual({ ...at(TRIP_BODY, C), status: 'toCancel' });
  });

  it('is a new one also where only one coordinate or the name is not known', () => {
    const { lat, lon } = at(TRIP_BODY, W);

    expect(at(moved(TRIP_BODY, W, { lat: 49, lon }), X)).toEqual({
      ...{ id: X, name: '', address: '', note: '', status: 'idea' },
      ...{ lat: 49, lon },
    });
    expect(at(moved(TRIP_BODY, W, { lat, lon: 8 }), X)).toMatchObject({ lat, lon: 8 });
    expect(at(moved(TRIP_BODY, W, { lat, lon, note: 'n' }), X)).toBeUndefined();
  });

  it('is changed itself when its booking is not used', () => {
    const trip = withStays(stay(Y, { status: 'booked' }));

    expect(at(moved(trip, Y), Y)).toMatchObject(place);
  });
});

it('the day before a loop keeps its nights when only the loop moves', () => {
  const trip = applied(TRIP_BODY, setNight(TRIP_BODY, { dayId: d4, stay: stay(X), scope: 'one' }));

  expect(stayStates(trip)[1]).toBe('C booked');
});
