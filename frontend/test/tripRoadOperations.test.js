import { describe, it, expect } from 'vitest';
import { joinDays, removeDay, splitDay, swapPlanB } from '../src/lib/tripBlocks.js';
import {
  addNote,
  addTours,
  endTrip,
  moveStop,
  putStopsBack,
  removeStop,
  removeTours,
  skipStops,
  stopToIdeas,
  tickStop,
  untickStop,
} from '../src/lib/tripChanges.js';
import { copyTrip, duplicateDay } from '../src/lib/tripCopies.js';
import { activeDays } from '../src/lib/tripDays.js';
import { applyOperations } from '../src/lib/tripOperations.js';
import { tripToFile } from '../src/lib/tripFile.js';
import { applied, expectSkipped, idMaker } from './trips.setup.js';
import { DAY_IDS, STOP_IDS, TRIP_BODY, TRIP_ID } from './trips.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const { a, b, c } = STOP_IDS;
const gone = { refused: 'gone' };
const nothingToDo = { refused: 'nothingToDo' };
const PLAN_B_STOP = { id: '00000009-0000-4000-8000-000000000009', name: 'Abbey', lat: 48, lon: 7 };
const RIDES = Array.from(
  { length: 6 },
  (_, index) => `0000000a-0000-4000-8000-00000000000${index}`,
);

const dayOf = (trip, dayId) => trip.days.find(({ id }) => id === dayId);
const withDay = (dayId, changes, trip = TRIP_BODY) => ({
  ...trip,
  days: trip.days.map((day) => (day.id === dayId ? { ...day, ...changes } : day)),
});
/** What the way has left on a day. */
const marksOf = (trip, dayId) => {
  const { tourIds, done, skippedStops } = dayOf(trip, dayId);
  return { tourIds, done, skippedStops };
};
const NO_MARKS = { tourIds: undefined, done: undefined, skippedStops: undefined };

describe('a stop on the way', () => {
  it('is ticked once it is reached, one after the other', () => {
    const one = applied(TRIP_BODY, tickStop(TRIP_BODY, { stopId: b }));
    const both = applied(one, tickStop(one, { stopId: c }));

    expect(marksOf(both, d2)).toEqual({ ...NO_MARKS, done: [b, c] });
    expect(tickStop(both, { stopId: b })).toEqual(nothingToDo);
  });

  it('leaves no trace once its tick is taken back', () => {
    const ticked = applied(TRIP_BODY, tickStop(TRIP_BODY, { stopId: b }));

    expect(applied(ticked, untickStop(ticked, { stopId: b }))).toStrictEqual(TRIP_BODY);
    expect(untickStop(TRIP_BODY, { stopId: b })).toEqual(nothingToDo);
  });

  it('is left out, and still planned', () => {
    const trip = applied(TRIP_BODY, skipStops(TRIP_BODY, { dayId: d2, stopIds: [b, c] }));

    expect(marksOf(trip, d2)).toEqual({ ...NO_MARKS, skippedStops: [b, c] });
    expect(dayOf(trip, d2).stops).toEqual(dayOf(TRIP_BODY, d2).stops);
  });

  it('comes back, one or all', () => {
    const trip = withDay(d2, { skippedStops: [b, c] });

    const one = applied(trip, putStopsBack(trip, { dayId: d2, stopIds: [c] }));
    expect(marksOf(one, d2).skippedStops).toEqual([b]);
    expect(applied(trip, putStopsBack(trip, { dayId: d2, stopIds: [b, c] }))).toStrictEqual(
      TRIP_BODY,
    );
  });

  it('counts as reached where it was left out before, and stays so', () => {
    const skipped = withDay(d2, { skippedStops: [b, c] });
    const reached = applied(skipped, tickStop(skipped, { stopId: c }));

    expect(marksOf(reached, d2)).toEqual({ ...NO_MARKS, done: [c], skippedStops: [b] });
    expect(skipStops(reached, { dayId: d2, stopIds: [b, c] })).toEqual(nothingToDo);
    const unticked = applied(reached, untickStop(reached, { stopId: c }));
    expect(marksOf(unticked, d2)).toEqual({ ...NO_MARKS, skippedStops: [b] });
  });

  it('is ticked on the day another device has moved it to', () => {
    const operation = tickStop(TRIP_BODY, { stopId: b });
    const moved = applied(TRIP_BODY, moveStop(TRIP_BODY, { stopId: b, toDayId: d4, index: 0 }));

    const trip = applied(moved, operation);
    expect([marksOf(trip, d2), marksOf(trip, d4)]).toEqual([NO_MARKS, { ...NO_MARKS, done: [b] }]);
  });

  it('that is gone, or a day that is, is told to the rider and skipped in the queue', () => {
    expect(tickStop(TRIP_BODY, { stopId: 'nobody' })).toEqual(gone);
    expect(skipStops(TRIP_BODY, { dayId: 'nobody', stopIds: [b] })).toEqual(gone);
    expectSkipped(TRIP_BODY, { kind: 'tickStop', stopId: 'nobody' });
    expectSkipped(TRIP_BODY, { kind: 'untickStop', stopId: 'nobody' });
    expectSkipped(TRIP_BODY, { kind: 'skipStops', dayId: 'nobody', stopIds: [b] });
    expectSkipped(TRIP_BODY, { kind: 'putStopsBack', dayId: 'nobody', stopIds: [b] });
  });

  it('loses its mark with its place in the day', () => {
    const trip = withDay(d2, { done: [b], skippedStops: [c] });

    for (const [operation, marks] of [
      [removeStop(trip, { stopId: b }), { skippedStops: [c] }],
      [stopToIdeas(trip, { stopId: c }), { done: [b] }],
      [moveStop(trip, { stopId: b, toDayId: d4, index: 0 }), { skippedStops: [c] }],
    ]) {
      const changed = applied(trip, operation);
      expect(marksOf(changed, d2)).toEqual({ ...NO_MARKS, ...marks });
      expect(marksOf(changed, d4)).toEqual(NO_MARKS);
    }
  });

  it('keeps its mark while plan B is ridden', () => {
    const trip = withDay(d2, { done: [b], planB: { stops: [PLAN_B_STOP] } });
    const swapped = applied(trip, swapPlanB(trip, { dayId: d2 }));

    expect(marksOf(swapped, d2).done).toEqual([b]);
    const reached = applied(swapped, tickStop(swapped, { stopId: PLAN_B_STOP.id }));
    expect(marksOf(reached, d2).done).toEqual([b, PLAN_B_STOP.id]);
  });
});

describe('a recorded ride', () => {
  const add = (trip, dayId, tourIds) => applied(trip, addTours(trip, { dayId, tourIds }));

  it('belongs to a day, beside others', () => {
    const trip = add(add(TRIP_BODY, d1, [RIDES[0]]), d1, [RIDES[1], RIDES[0]]);

    expect(marksOf(trip, d1)).toEqual({ ...NO_MARKS, tourIds: [RIDES[0], RIDES[1]] });
    expect(addTours(trip, { dayId: d1, tourIds: [RIDES[1]] })).toEqual(nothingToDo);
  });

  it('is on one day only: the last one it was given to', () => {
    const trip = add(add(TRIP_BODY, d1, [RIDES[0], RIDES[1]]), d2, [RIDES[0]]);

    expect(marksOf(trip, d1).tourIds).toEqual([RIDES[1]]);
    expect(marksOf(trip, d2).tourIds).toEqual([RIDES[0]]);
  });

  it('is taken off its day, wherever that is', () => {
    const trip = add(add(TRIP_BODY, d1, [RIDES[0], RIDES[1]]), d2, [RIDES[2]]);
    const others = applied(trip, removeTours(trip, { tourIds: [RIDES[0], RIDES[2]] }));

    expect(marksOf(others, d1).tourIds).toEqual([RIDES[1]]);
    expect(applied(others, removeTours(others, { tourIds: [RIDES[1]] }))).toStrictEqual(TRIP_BODY);
    expect(removeTours(TRIP_BODY, { tourIds: RIDES })).toEqual(nothingToDo);
  });

  it('finds no place on a day with five, nor on one that is gone', () => {
    const five = add(TRIP_BODY, d1, RIDES.slice(0, 5));

    expect(marksOf(five, d1).tourIds).toHaveLength(5);
    expect(addTours(five, { dayId: d1, tourIds: [RIDES[5]] })).toEqual({ refused: 'tooManyTours' });
    expect(addTours(five, { dayId: 'nobody', tourIds: [RIDES[5]] })).toEqual(gone);
  });
});

describe('a quick note', () => {
  const [text, more] = ['Fuel in Gérardmer', 'Fuel'];

  it('is a line below what the day has already', () => {
    const one = applied(TRIP_BODY, addNote(TRIP_BODY, { dayId: d2, text }));
    expect(dayOf(one, d2).note).toBe(text);

    const two = applied(one, addNote(one, { dayId: d2, text: more }));
    expect(dayOf(two, d2).note).toBe(`${text}\n${more}`);
  });

  it('is written once, however often it is sent', () => {
    const trip = withDay(d2, { note: `Before\n${text}\nAfter` });

    expect(addNote(trip, { dayId: d2, text })).toEqual(nothingToDo);
  });

  it('is refused on a day that is gone or full', () => {
    const full = withDay(d2, { note: 'x'.repeat(2000) });

    expect(addNote(full, { dayId: d2, text })).toEqual({ refused: 'noteTooLong' });
    expect(addNote(full, { dayId: 'nobody', text })).toEqual(gone);
  });
});

describe('the end of a trip before its last day', () => {
  it('skips every later day, which keeps all it has', () => {
    const trip = applied(TRIP_BODY, endTrip(TRIP_BODY, { dayId: d4 }));

    expect(activeDays(trip).map(({ id }) => id)).toEqual([d1, d2, d3, d4]);
    expect(dayOf(trip, d6)).toEqual({ ...dayOf(TRIP_BODY, d6), skipped: true });
    expect(trip.stays).toEqual(TRIP_BODY.stays);
  });

  it('is nothing new on the last day, and refused on one that is not ridden', () => {
    const trip = withDay(d5, { skipped: true });

    expect(endTrip(TRIP_BODY, { dayId: d6 })).toEqual(nothingToDo);
    expect(endTrip(trip, { dayId: d5 })).toEqual(gone);
    expectSkipped(trip, { kind: 'endTrip', dayId: 'nobody' });
  });
});

describe('what the way has left on a day', () => {
  const ridden = withDay(d2, { tourIds: [RIDES[0]], done: [b], skippedStops: [c] });

  it('that one of two joined days alone had goes on, and nothing is made up', () => {
    const joinedWith = (changes) => {
      const trip = withDay(d1, changes);
      return dayOf(applied(trip, joinDays(trip, { dayId: d1 })), d1);
    };

    expect(joinedWith({ tourIds: [RIDES[0]] }).tourIds).toEqual([RIDES[0]]);
    expect(Object.keys(joinedWith({}))).not.toContain('tourIds');
    const trip = withDay(d2, { tourIds: [RIDES[1]] });
    expect(dayOf(applied(trip, joinDays(trip, { dayId: d1 })), d1).tourIds).toEqual([RIDES[1]]);
  });

  it('comes together where two days become one', () => {
    const trip = withDay(d1, { tourIds: [RIDES[1]], done: [a] }, ridden);
    const joined = applied(trip, joinDays(trip, { dayId: d1 }));

    expect(marksOf(joined, d1)).toEqual({
      tourIds: [RIDES[1], RIDES[0]],
      done: [a, b],
      skippedStops: [c],
    });
  });

  it('stays with the first where a day is split', () => {
    const [newDayId, newStayId] = [idMaker(7)(), idMaker(8)()];
    const split = applied(
      ridden,
      splitDay(ridden, { dayId: d2, at: { beforeId: c }, newDayId, newStayId }),
    );

    expect(marksOf(split, d2)).toEqual({ ...NO_MARKS, tourIds: [RIDES[0]], done: [b] });
    expect(marksOf(split, newDayId)).toEqual(NO_MARKS);
  });

  it('goes with the day that is deleted', () => {
    const trip = applied(ridden, removeDay(ridden, { dayId: d2 }));

    expect(JSON.stringify(trip)).not.toContain(RIDES[0]);
  });

  it('is in no copy of the day or the trip, and in no file', () => {
    const twice = applied(ridden, duplicateDay(ridden, { dayId: d2, newId: idMaker(6) }));
    const copy = copyTrip(ridden, { id: TRIP_ID, name: 'Again', newId: idMaker(5) });
    const include = { notes: true, prices: true, contacts: true };
    const { trip: written } = JSON.parse(tripToFile(ridden, { routes: new Map(), include }).text);

    for (const day of [twice.days[2], ...copy.days, ...written.days]) {
      expect(Object.keys(day)).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(tourIds|done|skippedStops)$/)]),
      );
    }
  });

  it('is mended with the next change where it names a stop that is gone', () => {
    const stray = withDay(d2, { done: ['gone', b], skippedStops: ['gone'] });

    const { document } = applyOperations(stray, [{ kind: 'rename', name: 'Vosges' }]);
    expect(marksOf(document, d2)).toEqual({ ...NO_MARKS, done: [b] });
  });
});
