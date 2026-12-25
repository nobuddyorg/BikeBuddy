import { describe, it, expect } from 'vitest';
import { applyOperations } from '../src/lib/tripOperations.js';
import {
  addIdea,
  changeIdea,
  changeStop,
  ideaToStop,
  insertStop,
  moveStop,
  removeIdea,
  removeStop,
  stopToIdeas,
} from '../src/lib/tripChanges.js';
import { applied, expectSkipped, idMaker, ideaNames, outline } from './trips.setup.js';
import { DAY_IDS, STOP_IDS, TRIP_BODY, TRIP_LINE_ID } from './trips.js';

const { d1, d2, d3 } = DAY_IDS;
const { a, b, c } = STOP_IDS;
const newId = idMaker();
const [X, Y, IDEA_ID, OTHER_IDEA_ID] = [newId(), newId(), newId(), newId()];
const stop = { id: X, name: 'Mill', lat: 49.2, lon: 8 };
const idea = { id: IDEA_ID, name: 'Museum', note: 'Closed on Mondays', lat: 48.1, lon: 7.4 };
const gone = { refused: 'gone' };

const withIdeas = (...ideas) => ({ ...TRIP_BODY, ideas });
const withDay = (dayId, changes, trip = TRIP_BODY) => ({
  ...trip,
  days: trip.days.map((day) => (day.id === dayId ? { ...day, ...changes } : day)),
});
const planB = { stops: [{ ...stop, id: Y, name: 'Abbey' }], curvy: false };
const withPlanB = withDay(d2, { planB });
const line = withDay(d1, { lineId: TRIP_LINE_ID, stops: [] });

describe('a stop', () => {
  it.each([
    [0, `d1: ${X} a > W`],
    [1, `d1: a ${X} > W`],
    [9, `d1: a ${X} > W`],
  ])('is set at place %i', (index, expected) => {
    const operation = insertStop(TRIP_BODY, { dayId: d1, stop, index });

    expect(outline(applied(TRIP_BODY, operation))[0]).toBe(expected);
  });

  it('goes last where the stop it was set before is gone', () => {
    const operation = insertStop(TRIP_BODY, { dayId: d2, stop, index: 0 });

    expect(operation.beforeId).toBe(b);
    const without = applied(TRIP_BODY, removeStop(TRIP_BODY, { stopId: b }));
    expect(outline(applied(without, operation))[1]).toBe(`d2: c ${X} > C`);
  });

  it('is set once, also where it has moved on since', () => {
    const operation = insertStop(TRIP_BODY, { dayId: d1, stop, index: 0 });
    const moved = applied(TRIP_BODY, { ...operation, dayId: d2 });

    expect(applyOperations(moved, [operation])).toEqual({ document: moved, skipped: [] });
  });

  it('is refused on a day that is gone or keeps its exact line', () => {
    expect(insertStop(TRIP_BODY, { dayId: d1, stop, index: 9 })).toMatchObject({ beforeId: '' });
    expect(insertStop(TRIP_BODY, { dayId: 'nobody', stop, index: 0 })).toEqual(gone);
    expect(insertStop(line, { dayId: d1, stop, index: 0 })).toEqual({ refused: 'exactLine' });
    expectSkipped(TRIP_BODY, { kind: 'insertStop', dayId: 'nobody', stop, beforeId: '' });
  });

  it('moves to another day', () => {
    const operation = moveStop(TRIP_BODY, { stopId: b, toDayId: d1, index: 1 });

    expect(outline(applied(TRIP_BODY, operation)).slice(0, 2)).toEqual([
      'd1: a b > W',
      'd2: c > C',
    ]);
  });

  it('moves within its day, the place counted without it', () => {
    const operation = moveStop(TRIP_BODY, { stopId: b, toDayId: d2, index: 1 });

    expect(outline(applied(TRIP_BODY, operation))[1]).toBe('d2: c b > C');
    expect(moveStop(TRIP_BODY, { stopId: b, toDayId: d2, index: 0 })).toEqual({
      refused: 'nothingToDo',
    });
  });

  it('does not move once it or the day is gone', () => {
    const move = { kind: 'moveStop', stopId: b, toDayId: d1, beforeId: '' };

    expect(moveStop(TRIP_BODY, { stopId: 'nobody', toDayId: d1, index: 0 })).toEqual(gone);
    expect(moveStop(TRIP_BODY, { stopId: b, toDayId: 'nobody', index: 0 })).toEqual(gone);
    expectSkipped(TRIP_BODY, { ...move, stopId: 'nobody' });
    expectSkipped(TRIP_BODY, { ...move, toDayId: 'nobody' });
  });

  it('takes a name and a time, and loses them again', () => {
    const named = applied(
      TRIP_BODY,
      changeStop(TRIP_BODY, { stopId: b, changes: { name: 'Castle', visitMinutes: 45 } }),
    );
    const plain = applied(named, changeStop(named, { stopId: b, unset: ['visitMinutes'] }));

    expect(named.days[1].stops[0]).toMatchObject({ name: 'Castle', visitMinutes: 45 });
    expect(named.days[1].stops[1]).toEqual(TRIP_BODY.days[1].stops[1]);
    expect('visitMinutes' in plain.days[1].stops[0]).toBe(false);
    expectSkipped(TRIP_BODY, { kind: 'changeStop', stopId: 'nobody', changes: { name: 'x' } });
  });

  it('is removed, once', () => {
    expect(outline(applied(TRIP_BODY, removeStop(TRIP_BODY, { stopId: b })))[1]).toBe('d2: c > C');
    expect(removeStop(TRIP_BODY, { stopId: 'nobody' })).toEqual(gone);
  });

  it('of a plan B changes and goes in the same way', () => {
    const changed = applied(
      withPlanB,
      changeStop(withPlanB, { stopId: Y, changes: { name: 'x' } }),
    );
    const removed = applied(withPlanB, removeStop(withPlanB, { stopId: Y }));

    expect(changed.days[1].planB).toEqual({ ...planB, stops: [{ ...planB.stops[0], name: 'x' }] });
    expect(removed.days[1].planB).toEqual({ stops: [], curvy: false });
    expect('planB' in removed.days[0]).toBe(false);
  });
});

describe('the ideas', () => {
  it('take a stop that keeps its id', () => {
    const trip = applied(TRIP_BODY, stopToIdeas(TRIP_BODY, { stopId: b }));
    const { name, lat, lon } = TRIP_BODY.days[1].stops[0];

    expect(outline(trip)[1]).toBe('d2: c > C');
    expect(trip.ideas).toEqual([{ id: b, name, note: '', lat, lon }]);
  });

  it('call a stop without a name after its position', () => {
    const trip = withDay(d1, { stops: [{ ...stop, name: ' ' }] });

    expect(ideaNames(applied(trip, stopToIdeas(trip, { stopId: X })))).toEqual(['49.2, 8']);
  });

  it('take a stop of a plan B, and none that is gone', () => {
    expect(ideaNames(applied(withPlanB, stopToIdeas(withPlanB, { stopId: Y })))).toEqual(['Abbey']);
    expect(stopToIdeas(TRIP_BODY, { stopId: 'nobody' })).toEqual(gone);
    applied(TRIP_BODY, { kind: 'stopToIdeas', stopId: 'nobody' });
  });

  it('give a stop, and its note to the day', () => {
    const other = { ...idea, id: OTHER_IDEA_ID };
    const trip = withDay(d2, { note: 'Start early' }, withIdeas(idea, other));
    const planned = applied(trip, ideaToStop(trip, { ideaId: IDEA_ID, dayId: d2, index: 1 }));
    const { id, name, lat, lon } = idea;

    expect(outline(planned)[1]).toBe(`d2: b ${IDEA_ID} c > C`);
    expect(planned.days[1].stops[1]).toEqual({ id, name, lat, lon });
    expect(planned.days[1].note).toBe('Start early\nMuseum: Closed on Mondays');
    expect(planned.days[0]).toEqual(trip.days[0]);
    expect(planned.ideas).toEqual([other]);
  });

  it('leave the note of the day alone without one of their own', () => {
    const trip = withIdeas({ ...idea, note: ' ' });

    expect(
      applied(trip, ideaToStop(trip, { ideaId: IDEA_ID, dayId: d1, index: 0 })).days[0].note,
    ).toBe('');
  });

  it('give nothing without a position, twice or to a day that is gone', () => {
    const { lat, lon, ...placeless } = idea;
    const move = { ideaId: IDEA_ID, dayId: d1, index: 0 };

    expect([lat, lon]).toHaveLength(2);
    expect(ideaToStop(withIdeas(placeless), move)).toEqual({ refused: 'noPlace' });
    expect(ideaToStop(TRIP_BODY, move)).toEqual(gone);
    expect(ideaToStop(withIdeas(idea), { ...move, dayId: 'nobody' })).toEqual(gone);
    expectSkipped(TRIP_BODY, { kind: 'ideaToStop', ideaId: IDEA_ID, dayId: d1, beforeId: '' });
    expectSkipped(withIdeas(idea), {
      ...{ kind: 'ideaToStop', ideaId: IDEA_ID, beforeId: '' },
      dayId: 'nobody',
    });
  });

  it('are written, changed and removed', () => {
    const more = applied(TRIP_BODY, addIdea(TRIP_BODY, { idea }));
    const nowhere = { ...idea, lat: undefined, lon: undefined };
    expect(addIdea(TRIP_BODY, { idea: nowhere })).toEqual({ kind: 'addIdea', idea: nowhere });
    const changed = applied(more, changeIdea(more, { ideaId: IDEA_ID, changes: { note: 'Go' } }));
    const placeless = applied(more, changeIdea(more, { ideaId: IDEA_ID, unset: ['lat', 'lon'] }));

    expect(more.ideas).toEqual([idea]);
    expect(changed.ideas).toEqual([{ ...idea, note: 'Go' }]);
    expect(placeless.ideas).toEqual([{ id: IDEA_ID, name: 'Museum', note: 'Closed on Mondays' }]);
    expect(applied(more, removeIdea(more, { ideaId: IDEA_ID })).ideas).toEqual([]);
    expect(removeIdea(TRIP_BODY, { ideaId: IDEA_ID })).toEqual(gone);
    expectSkipped(TRIP_BODY, { kind: 'changeIdea', ideaId: IDEA_ID, changes: { note: 'Go' } });
  });

  it('are not written a second time under the id of a stop', () => {
    const trip = applied(TRIP_BODY, { kind: 'addIdea', idea: { ...idea, id: a } });

    expect(trip.ideas).toEqual([]);
  });
});

it('the order of stops leaves out what is gone, and keeps what came since last', () => {
  const trip = withDay(d2, { stops: [stop, ...TRIP_BODY.days[1].stops] });
  const operation = { kind: 'orderStops', dayId: d2, stopIds: [c, 'nobody', b] };

  expect(outline(applied(trip, operation))[1]).toBe(`d2: c b ${X} > C`);
  expectSkipped(TRIP_BODY, { ...operation, dayId: 'nobody' });
  expect(outline(applied(TRIP_BODY, { ...operation, dayId: d3 }))[2]).toBe('d3:  > C');
});
