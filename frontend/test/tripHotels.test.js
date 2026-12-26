import { describe, expect, it } from 'vitest';
import { hotelAtTheEnd, withHotels } from '../src/lib/tripHotels.js';
import { countingIds, smallTrip } from './smallTrip.js';
import { applied, idMaker } from './trips.setup.js';

const METZ = { name: 'Metz', lat: 49.12, lon: 6.177 };
const COLMAR = { name: 'Colmar', lat: 48.079, lon: 7.358 };
const at = (place) => ({ kind: 'place', ...place });
const day = (end, changes = {}) => ({
  id: newDayId(),
  title: '',
  note: '',
  stops: [],
  end,
  ...changes,
});
const tripOver = (...days) => smallTrip({ days, stays: [] });
const newDayId = idMaker(8);
const NEW_ID = idMaker()();
const NOT_BOOKED = { address: '', note: '', status: 'idea' };

const endsOf = ({ days, stays }) =>
  days.map(({ end }) =>
    end.kind === 'stay' ? stays.find(({ id }) => id === end.stayId).name : end.kind,
  );

describe('the nights at a mere place', () => {
  it('become hotels that are not booked, but for the end of the trip', () => {
    const trip = withHotels(tripOver(day(at(METZ)), day(at(COLMAR))), countingIds());

    expect(endsOf(trip)).toEqual(['Metz', 'place']);
    expect(trip.stays).toEqual([{ id: expect.any(String), ...METZ, ...NOT_BOOKED }]);
  });

  it('are one hotel for all nights in a row, also behind the last ride', () => {
    const trip = withHotels(
      tripOver(day(at(METZ)), day(at(COLMAR)), day(at(COLMAR))),
      countingIds(),
    );

    expect(endsOf(trip)).toEqual(['Metz', 'Colmar', 'Colmar']);
    expect(trip.stays).toHaveLength(2);
  });

  it('leave a skipped day, an open night, a hotel and home as they are', () => {
    const before = smallTrip();
    const days = [
      ...before.days,
      day({ kind: 'open' }),
      day(at(METZ), { skipped: true }),
      day({ kind: 'start' }),
    ];
    const trip = smallTrip({ days });

    expect(withHotels(trip, countingIds())).toEqual(trip);
  });
});

describe('a day more behind the end of a trip', () => {
  it('makes a hotel of the place where that was', () => {
    const trip = tripOver(day(at(METZ)), day(at(COLMAR), { skipped: true }));
    const [operation, ...others] = hotelAtTheEnd(trip, NEW_ID);

    expect(others).toEqual([]);
    const after = applied(trip, operation);
    expect(endsOf(after)).toEqual(['Metz', 'place']);
    expect(after.stays).toEqual([{ id: NEW_ID, ...METZ, ...NOT_BOOKED }]);
  });

  it('takes the nights in a row there along', () => {
    const trip = tripOver(day(at(METZ)), day(at(METZ)));
    expect(endsOf(applied(trip, hotelAtTheEnd(trip, NEW_ID)[0]))).toEqual(['Metz', 'Metz']);
  });

  it.each([
    ['home', { kind: 'start' }],
    ['an open night', { kind: 'open' }],
  ])('changes nothing behind %s', (_, end) => {
    expect(hotelAtTheEnd(tripOver(day(end)), NEW_ID)).toEqual([]);
  });
});
