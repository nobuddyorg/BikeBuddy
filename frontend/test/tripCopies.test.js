import { describe, it, expect } from 'vitest';
import { copyTrip, duplicateDay } from '../src/lib/tripCopies.js';
import { dayEnds, dayKind } from '../src/lib/tripDays.js';
import { tripBody } from '../src/lib/tripOperations.js';
import { applied, broken, idMaker, outline } from './trips.setup.js';
import {
  DAY_IDS,
  STAY_IDS,
  TRIP_BODY,
  TRIP_HELPERS,
  TRIP_ID,
  fullTripBody,
  tripDocument,
} from './trips.js';

const { d2, d4 } = DAY_IDS;
const { W, C, T } = STAY_IDS;
const ids = idMaker(6);
const [N, S1, S2, S3] = [ids(), ids(), ids(), ids()];
const withoutIds = (items) => items.map(({ id, ...item }) => ({ ...item, hadId: Boolean(id) }));

describe('a day ridden once more', () => {
  it('is another loop from the same hotel', () => {
    const trip = applied(TRIP_BODY, duplicateDay(TRIP_BODY, { dayId: d4, newId: idMaker(6) }));

    expect(outline(trip).slice(3, 5)).toEqual(['d4: e > C', `${N}: ${S1} > C`]);
    expect(dayKind(trip, N)).toBe('loop');
    expect(withoutIds(trip.days[4].stops)).toEqual(withoutIds(TRIP_BODY.days[3].stops));
  });

  it('leads to the same end from there, with its plan B', () => {
    const planB = { stops: TRIP_BODY.days[3].stops, curvy: true };
    const days = TRIP_BODY.days
      .with(1, { ...TRIP_BODY.days[1], planB, note: 'Go' })
      .toSpliced(3, 1);
    const trip = { ...TRIP_BODY, days };
    const copied = applied(trip, duplicateDay(trip, { dayId: d2, newId: idMaker(6) }));

    expect(copied.days[2]).toEqual({
      ...days[1],
      id: N,
      stops: [
        { ...days[1].stops[0], id: S1 },
        { ...days[1].stops[1], id: S2 },
      ],
      planB: { curvy: true, stops: [{ ...planB.stops[0], id: S3 }] },
    });
  });

  it('is refused once it is gone', () => {
    expect(duplicateDay(TRIP_BODY, { dayId: 'nobody', newId: ids })).toEqual({ refused: 'gone' });
  });
});

describe('a copy of a trip', () => {
  const copied = (trip) => copyTrip(trip, { id: TRIP_ID, name: 'Again', newId: idMaker(5) });
  const allIds = (trip) => JSON.stringify(trip).match(/[0-9a-f]{8}-0000-4000-8000-[0-9a-f]{12}/g);

  it('has the same days, places and settings under ids of its own', () => {
    const idea = { id: S1, name: 'Museum', note: '', lat: 1, lon: 1 };
    const trip = { ...TRIP_BODY, ideas: [idea], calendarSequence: 3 };
    const copy = copied(trip);
    const places = (one) => dayEnds(one).map(({ from, to }) => ({ from, to }));

    expect(copy).toMatchObject({ id: TRIP_ID, kind: 'trip', name: 'Again', calendarSequence: 0 });
    expect(places(copy)).toEqual(places(trip));
    expect(copy.defaults).toEqual(trip.defaults);
    expect(withoutIds(copy.ideas)).toEqual(withoutIds(trip.ideas));
    expect(withoutIds(copy.days.flatMap(({ stops }) => stops))).toEqual(
      withoutIds(trip.days.flatMap(({ stops }) => stops)),
    );
    expect(allIds(copy).filter((id) => id !== TRIP_ID && allIds(trip).includes(id))).toEqual([]);
    expect(broken(tripBody(copy))).toEqual([]);
  });

  it('has no picture of rides it does not have, and is not in the archive', () => {
    const cover = { tourId: 'a', imageId: 'p' };
    const copy = copied({ ...TRIP_BODY, cover, archived: true });

    expect(copy).not.toHaveProperty('cover');
    expect(copy).not.toHaveProperty('archived');
  });

  it('has no dates and no bookings', () => {
    const copy = copied(tripDocument());
    const { bookedFrom, bookedNights, price, ...hotel } = TRIP_BODY.stays[0];

    expect([bookedFrom, bookedNights, price]).toHaveLength(3);
    expect('startDate' in copy).toBe(false);
    expect('revision' in copy).toBe(false);
    expect(copy.stays[0]).toEqual({ ...hotel, id: copy.stays[0].id, status: 'idea' });
  });

  it('is to be packed and paid for anew, without the papers', () => {
    const { list, costs } = TRIP_HELPERS;
    const copy = copied({ ...TRIP_BODY, ...TRIP_HELPERS });

    expect(copy.list.map(({ id, ...item }) => [id !== list[0].id, item])).toStrictEqual([
      [true, { text: 'Chain spray', group: 'Tools' }],
      [true, { text: 'Passport', group: '' }],
    ]);
    expect(copy.costs).toStrictEqual({
      ...costs,
      lines: [{ ...costs.lines[0], id: copy.costs.lines[0].id }],
    });
    expect(copy.costs.lines[0].id).not.toBe(costs.lines[0].id);
    expect(copy).not.toHaveProperty('papers');
    expect(copied(TRIP_BODY)).not.toHaveProperty('list');
    expect(copied(TRIP_BODY)).not.toHaveProperty('costs');
    expect(broken(tripBody(copy))).toEqual([]);
  });

  it('leaves out stays that were cancelled, and keeps the alternatives', () => {
    const [first, second, third] = TRIP_BODY.stays;
    const stay = (id, changes) => ({ ...third, id, name: id, ...changes });
    const trip = {
      ...TRIP_BODY,
      stays: [
        ...[{ ...first, status: 'cancelled' }, second, third],
        stay('inn', { alternativeTo: T }),
        stay('tent', { status: 'booked' }),
        stay('old', { status: 'cancelled' }),
        stay('late', { status: 'toCancel' }),
        stay('hut', { alternativeTo: 'old' }),
      ],
    };
    const copy = copied(trip);

    expect(copy.stays.map(({ name }) => name)).toEqual([
      ...[first.name, second.name, third.name, 'inn', 'tent', 'hut'],
    ]);
    expect(copy.stays[3].alternativeTo).toBe(copy.stays[2].id);
    expect(copy.stays.filter((one) => 'alternativeTo' in one)).toHaveLength(1);
    expect([W, C, T].some((id) => allIds(copy).includes(id))).toBe(false);
  });

  it('of four weeks is as good as the first', () => {
    expect(broken(tripBody(copied(fullTripBody())))).toEqual([]);
  });
});
