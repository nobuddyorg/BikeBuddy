import { describe, it, expect } from 'vitest';
import { dayMove, dayOffers, dayStep, dropPlace } from '../src/lib/dayOffers.js';
import { applied } from './trips.setup.js';
import { DAY_IDS, DAY_ROUTE, STOP_IDS, TRIP_BODY, TRIP_LINE_ID } from './trips.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;

const withDays = (changes) => ({
  ...TRIP_BODY,
  days: TRIP_BODY.days.map((day) => ({ ...day, ...changes[day.id] })),
});
const orderAfter = (trip, { operation }) => applied(trip, operation).days.map(({ id }) => id);

describe('where a dropped day lands', () => {
  it('is counted without all that moves along', () => {
    expect(dropPlace(TRIP_BODY, { dayId: d5, dayIdsBefore: [d1] })).toBe(1);
    // The day a hotel is reached takes its nights there along.
    expect(dropPlace(TRIP_BODY, { dayId: d2, dayIdsBefore: [d1, d3, d4, d5] })).toBe(2);
    // A loop moves alone.
    expect(dropPlace(TRIP_BODY, { dayId: d4, dayIdsBefore: [d1, d2] })).toBe(2);
  });
});

describe('a day one place on', () => {
  it('changes places with the day before or after it', () => {
    expect(orderAfter(TRIP_BODY, dayStep(TRIP_BODY, { dayId: d6, step: -1 }))).toEqual([
      ...[d1, d2, d3, d4, d6, d5],
    ]);
    expect(orderAfter(TRIP_BODY, dayStep(TRIP_BODY, { dayId: d1, step: 1 }))).toEqual([
      ...[d2, d3, d4, d1, d5, d6],
    ]);
  });

  it('goes nowhere from either end', () => {
    expect(dayStep(TRIP_BODY, { dayId: d1, step: -1 })).toEqual({
      operation: { refused: 'nothingToDo' },
    });
    expect(dayStep(TRIP_BODY, { dayId: d6, step: 1 })).toEqual({
      operation: { refused: 'nothingToDo' },
    });
  });

  it('asks what becomes of a loop that leaves its hotel', () => {
    expect(dayStep(TRIP_BODY, { dayId: d4, step: 1 })).toEqual({ leaves: 4 });
    expect(orderAfter(TRIP_BODY, dayStep(TRIP_BODY, { dayId: d4, step: -1 }))).toEqual([
      ...[d1, d2, d4, d3, d5, d6],
    ]);
    expect(dayMove(TRIP_BODY, { dayId: d4, toIndex: 0 })).toEqual({ leaves: 0 });
    expect(dayMove(TRIP_BODY, { dayId: d4, toIndex: 5 })).toEqual({ leaves: 5 });
  });

  it('has nothing to ask about a loop that stays where it is', () => {
    expect(dayMove(TRIP_BODY, { dayId: d4, toIndex: 3 })).toEqual({
      operation: { refused: 'nothingToDo' },
    });
  });

  it('keeps a day of rest, and a loop with nowhere to go, at the hotel', () => {
    const refused = { operation: { refused: 'leavesRun' } };
    expect(dayStep(TRIP_BODY, { dayId: d3, step: -1 })).toEqual(refused);
    expect(dayMove(TRIP_BODY, { dayId: d4, toIndex: 6 })).toEqual(refused);
    expect(dayMove(TRIP_BODY, { dayId: d4, toIndex: -1 })).toEqual(refused);
  });
});

describe('the menu of a day', () => {
  const offers = (dayId, { trip = TRIP_BODY, route, today = '2000-01-01' } = {}) => [
    ...dayOffers(trip, { dayId, route, today }),
  ];

  it('has all that a day with a route can do', () => {
    expect(offers(d2, { route: DAY_ROUTE })).toEqual([
      ...['note', 'earlier', 'later', 'reverse', 'loop', 'split', 'join', 'duplicate', 'planB'],
      ...['transfer', 'optional', 'skip', 'nearby', 'gpx', 'toPlans', 'delete'],
    ]);
  });

  it('can end the trip there once it has begun, but not at its last day', () => {
    const trip = { ...TRIP_BODY, startDate: '2027-06-03' };
    const isOffered = (dayId, context) =>
      offers(dayId, { trip, today: '2027-06-03', ...context }).includes('endHere');
    expect(isOffered(d2)).toBe(true);
    expect(isOffered(d2, { today: '2027-06-02' })).toBe(false);
    expect(isOffered(d6)).toBe(false);
    expect(
      isOffered(d5, { trip: { ...trip, days: withDays({ [d6]: { skipped: true } }).days } }),
    ).toBe(false);
    expect(isOffered(d2, { trip: { ...trip, startDate: undefined } })).toBe(false);
    const allSkipped = trip.days.map((day) => ({ ...day, skipped: true }));
    expect(isOffered(d2, { trip: { ...trip, days: allSkipped } })).toBe(false);
  });

  it('has rides for a day that has come, up to five', () => {
    const trip = { ...TRIP_BODY, startDate: '2027-06-03' };
    const rides = (dayId, context) =>
      offers(dayId, { trip, route: DAY_ROUTE, today: '2027-06-04', ...context }).filter((name) =>
        ['chooseRide', 'mark'].includes(name),
      );
    expect(rides(d1)).toEqual(['chooseRide', 'mark']);
    expect(rides(d2)).toEqual(['chooseRide', 'mark']);
    expect(rides(d3)).toEqual([]);
    expect(rides(d1, { trip: { ...trip, startDate: undefined } })).toEqual([]);
    expect(rides(d1, { route: undefined })).toEqual(['chooseRide']);
    const holding = (count) =>
      withDays({ [d1]: { tourIds: Array.from({ length: count }, (_, index) => `${index}`) } });
    expect(rides(d1, { trip: holding(4) })).toEqual(['chooseRide']);
    expect(rides(d1, { trip: holding(5) })).toEqual([]);
  });

  it('leaves out what does not fit the day', () => {
    // One stop only, and no route yet.
    expect(offers(d1)).toEqual([
      ...['note', 'later', 'loop', 'split', 'join', 'duplicate', 'planB'],
      ...['transfer', 'optional', 'skip', 'toPlans', 'delete'],
    ]);
    // Home, and nothing behind it.
    expect(offers(d6)).toEqual([
      ...['note', 'earlier', 'split', 'duplicate', 'planB', 'transfer', 'optional', 'skip'],
      ...['toPlans', 'delete'],
    ]);
    expect(offers(d5)).not.toContain('split');
    expect(offers(d5, { route: DAY_ROUTE })).toContain('split');
  });

  it('is short for a day of rest', () => {
    expect(offers(d3)).toEqual(['note', 'later', 'loop', 'join', 'suggestLoop', 'delete']);
  });

  it('suggests a loop only from a hotel', () => {
    const atHome = withDays({ [d1]: { stops: [], end: { kind: 'start' } } });
    expect(offers(d1, { trip: atHome })).not.toContain('suggestLoop');
  });

  it('lets a loop leave its hotel either way', () => {
    const trip = { ...TRIP_BODY, days: TRIP_BODY.days.filter(({ id }) => id !== d3) };
    expect(offers(d4, { trip })).toEqual(expect.arrayContaining(['earlier', 'later']));
  });

  it('offers a second plan B to nobody', () => {
    expect(offers(d1, { trip: withDays({ [d1]: { planB: { stops: [] } } }) })).not.toContain(
      'planB',
    );
  });

  it('lets an exact line be made movable, once it is there', () => {
    const trip = withDays({ [d5]: { lineId: TRIP_LINE_ID } });
    expect(offers(d5, { trip, route: DAY_ROUTE })).toEqual([
      ...['note', 'earlier', 'later', 'loop', 'duplicate', 'movable', 'optional', 'skip'],
      ...['gpx', 'delete'],
    ]);
    expect(offers(d5, { trip })).not.toContain('movable');
  });

  it('has no plan of a day whose night is open', () => {
    expect(offers(d1, { trip: withDays({ [d1]: { end: { kind: 'open' } } }) })).toEqual([
      ...['note', 'later', 'split', 'join', 'duplicate', 'planB', 'transfer', 'optional', 'skip'],
      'delete',
    ]);
  });

  it('still offers to join days that hold too many stops together, to say so', () => {
    const [first] = TRIP_BODY.days;
    const stops = Array.from({ length: 7 }, (_, index) => ({
      ...first.stops[0],
      id: `${STOP_IDS.a}-${index}`,
    }));
    expect(offers(d1, { trip: withDays({ [d1]: { stops } }) })).toContain('join');
  });

  it('brings a skipped day back or deletes it', () => {
    expect(offers(d5, { trip: withDays({ [d5]: { skipped: true } }) })).toEqual([
      ...['restore', 'delete'],
    ]);
  });

  it('keeps the only day of a trip, and has nothing for one that is gone', () => {
    const trip = { ...TRIP_BODY, days: [TRIP_BODY.days[5]] };
    expect(offers(d6, { trip })).toEqual([
      ...['note', 'split', 'duplicate', 'planB', 'transfer', 'optional', 'toPlans'],
    ]);
    expect(offers('nobody')).toEqual([]);
  });
});
