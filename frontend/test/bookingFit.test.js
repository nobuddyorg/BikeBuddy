import { describe, it, expect } from 'vitest';
import { bookingFit, checkInFit } from '../src/lib/bookingFit.js';
import { nightsAt } from '../src/lib/tripDays.js';
import { STAY_IDS, TRIP_BODY } from './trips.js';

const [atTheGate, onTheCanal, byTheLake] = TRIP_BODY.stays;
const exampleRuns = () => nightsAt(TRIP_BODY);
const run = (arrives, nights, stayId = STAY_IDS.C) => ({ stayId, dayIds: [], arrives, nights });
const booked = (bookedFrom, bookedNights) => ({ ...onTheCanal, bookedFrom, bookedNights });

describe('a booking', () => {
  it.each([
    ['fits', atTheGate, { kind: 'fits' }],
    ['is too short', onTheCanal, { kind: 'tooFewNights', booked: 2, needed: 3 }],
    ['is none', byTheLake, { kind: 'notBooked' }],
  ])('of the example %s', (_name, stay, expected) => {
    expect(bookingFit({ stay, runs: exampleRuns() })).toEqual(expected);
  });

  it('is for another date', () => {
    expect(bookingFit({ stay: booked('2027-06-04', 1), runs: [run('2027-06-05', 5)] })).toEqual({
      kind: 'otherDate',
      bookedFrom: '2027-06-04',
      arrives: '2027-06-05',
    });
  });

  it('has too few nights, or too many', () => {
    const fit = (nights) =>
      bookingFit({ stay: booked('2027-06-04', nights), runs: [run('2027-06-04', 5)] });

    expect(fit(2)).toEqual({ kind: 'tooFewNights', booked: 2, needed: 5 });
    expect(fit(6)).toEqual({ kind: 'tooManyNights', booked: 6, needed: 5 });
  });

  it('is unused where the trip has no night there', () => {
    const others = exampleRuns().filter(({ stayId }) => stayId !== STAY_IDS.C);

    expect(bookingFit({ stay: onTheCanal, runs: others })).toEqual({ kind: 'unused' });
    expect(bookingFit({ stay: { ...onTheCanal, status: 'toCancel' }, runs: others })).toEqual({
      kind: 'notBooked',
    });
  });

  it('is for the nights it begins with, else for the first ones', () => {
    const twice = [run('2027-06-04', 1), run('2027-06-08', 2)];

    expect(bookingFit({ stay: booked('2027-06-08', 2), runs: twice })).toEqual({ kind: 'fits' });
    expect(bookingFit({ stay: booked('2027-06-09', 2), runs: twice })).toMatchObject({
      arrives: '2027-06-04',
    });
  });

  it('is not judged without its dates or those of the trip', () => {
    const unknown = { kind: 'unknown' };

    expect(bookingFit({ stay: onTheCanal, runs: [run('', 3)] })).toEqual(unknown);
    expect(bookingFit({ stay: booked(undefined, undefined), runs: exampleRuns() })).toEqual(
      unknown,
    );
    expect(bookingFit({ stay: booked('2027-06-04', undefined), runs: exampleRuns() })).toEqual(
      unknown,
    );
    expect(bookingFit({ stay: booked(undefined, 2), runs: exampleRuns() })).toEqual(unknown);
  });
});

describe('an arrival', () => {
  const at = (hours, minutes = 0) => hours * 60 + minutes;

  it.each([
    ['55 minutes early', at(14, 5), at(15), undefined, { kind: 'early', minutes: 55 }],
    ['just in time to open', at(15), at(15), undefined, { kind: 'fits', minutes: 0 }],
    ['with 20 minutes left', at(20, 10), undefined, at(20, 30), { kind: 'tight', minutes: 20 }],
    ['with half an hour left', at(20), undefined, at(20, 30), { kind: 'fits', minutes: 30 }],
    ['at the last minute', at(20, 30), undefined, at(20, 30), { kind: 'tight', minutes: 0 }],
    ['10 minutes late', at(20, 40), undefined, at(20, 30), { kind: 'late', minutes: 10 }],
    ['before an end after midnight', at(23, 30), at(15), at(1), { kind: 'fits', minutes: 90 }],
    ['after midnight', at(24, 40), at(15), at(1), { kind: 'tight', minutes: 20 }],
    ['after midnight, too late', at(25, 1), undefined, at(1), { kind: 'late', minutes: 1 }],
    ['before an end at noon', at(11), undefined, at(12), { kind: 'fits', minutes: 60 }],
    ['at a hotel open round the clock', at(18), 0, 0, { kind: 'fits', minutes: 360 }],
    [
      'before an end that is a start on the next day',
      at(15),
      at(15),
      at(14, 59),
      { kind: 'fits', minutes: 1439 },
    ],
    ['of which nothing is known', at(20), undefined, undefined, { kind: 'unknown', minutes: 0 }],
  ])('%s', (_name, arriveMinute, fromMinute, untilMinute, expected) => {
    expect(checkInFit({ arriveMinute, fromMinute, untilMinute })).toEqual(expected);
  });
});
