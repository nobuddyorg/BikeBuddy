import { describe, it, expect } from 'vitest';
import { tripHints } from '../src/lib/tripHints.js';
import { bookingFit } from '../src/lib/bookingFit.js';
import { nightsAt } from '../src/lib/tripDays.js';
import { applied } from './trips.setup.js';
import { DAY_IDS, STAY_IDS, TRIP_BODY, TRIP_LINE_ID } from './trips.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const { W, C, T } = STAY_IDS;
const TODAY = '2027-05-01';
const features = ['moveNight'];

const withDays = (changes, trip = TRIP_BODY) => ({
  ...trip,
  days: trip.days.map((day) => ({ ...day, ...changes[day.id] })),
});
const withStays = (changes, trip = TRIP_BODY) => ({
  ...trip,
  stays: trip.stays.map((stay) => ({ ...stay, ...changes[stay.id] })),
});
const fitsOf = (trip) =>
  trip.stays.map((stay) => ({
    stayId: stay.id,
    dayId: nightsAt(trip).find(({ stayId }) => stayId === stay.id)?.dayIds[0] ?? '',
    booking: bookingFit({ stay, runs: nightsAt(trip) }),
  }));
/** No booking to judge, so only what a test is about shows. */
const FREE = withStays({ [W]: { status: 'idea' }, [C]: { status: 'idea' } });
const hintsOf = (trip, { loads = [], today = TODAY, ...known } = {}) => {
  const hints = tripHints({
    trip,
    loads: new Map(loads),
    fits: fitsOf(trip),
    today,
    features,
    ...known,
  });
  hints.filter(({ operation }) => operation).forEach(({ operation }) => applied(trip, operation));
  return hints;
};
const changeDay = (dayId, changes, unset = []) => ({ kind: 'changeDay', dayId, changes, unset });
const status = (stayId, value) => ({ kind: 'changeStay', stayId, changes: { status: value } });

it('nothing is worth a look on a trip that is well planned', () => {
  expect(hintsOf(FREE)).toEqual([]);
});

describe('a day that arrives after check-in', () => {
  const late = (minutes) => [[d1, [{ kind: 'afterCheckIn', minutes }]]];
  const operationOf = (minutes, trip = FREE) =>
    hintsOf(trip, { loads: late(minutes) })[0].operation;

  it('leaves early enough, on the quarter of an hour', () => {
    expect(hintsOf(FREE, { loads: late(10) })).toEqual([
      { kind: 'afterCheckIn', dayId: d1, operation: changeDay(d1, { departMinute: 525 }) },
    ]);
    expect(operationOf(30)).toEqual(changeDay(d1, { departMinute: 510 }));
    expect(operationOf(180)).toEqual(changeDay(d1, { departMinute: 360 }));
    expect(operationOf(30, withDays({ [d1]: { departMinute: 600 } }, FREE))).toEqual(
      changeDay(d1, { departMinute: 570 }),
    );
  });

  it('takes the fastest way rather than leave before six', () => {
    expect(operationOf(181)).toEqual(changeDay(d1, { transfer: true }));
  });
});

describe('a day that is too long', () => {
  const long = [[d5, [{ kind: 'long', seconds: 30_000 }]]];
  const uneven = [[d5, [{ kind: 'uneven', seconds: 20_000, medianSeconds: 9000 }]]];
  const curvyDay = withDays({ [d5]: { curvy: true } }, FREE);
  const curvyTrip = { ...FREE, defaults: { ...FREE.defaults, curvy: true } };

  it('takes fewer curves first, else the fastest way', () => {
    const transfer = [{ kind: 'long', dayId: d5, operation: changeDay(d5, { transfer: true }) }];

    expect(hintsOf(curvyDay, { loads: long })[0].operation).toEqual(changeDay(d5, {}, ['curvy']));
    expect(hintsOf(curvyTrip, { loads: long })[0].operation).toEqual(
      changeDay(d5, { curvy: false }),
    );
    expect(hintsOf(FREE, { loads: long })).toEqual(transfer);
  });

  it('has no curves to give up where it has stops', () => {
    const loads = [[d2, long[0][1]]];

    expect(hintsOf(curvyTrip, { loads })[0].operation).toEqual(changeDay(d2, { transfer: true }));
  });

  it('is not mentioned where nothing is left to do', () => {
    const line = withDays({ [d5]: { lineId: TRIP_LINE_ID } }, FREE);

    expect(hintsOf(withDays({ [d5]: { transfer: true } }, FREE), { loads: long })).toEqual([]);
    expect(hintsOf(line, { loads: long })).toEqual([]);
    expect(hintsOf(FREE, { loads: uneven })).toEqual([]);
  });

  it('for the trip takes fewer curves, said once', () => {
    const operation = changeDay(d5, {}, ['curvy']);
    const both = [[d5, [...long[0][1], ...uneven[0][1]]]];

    expect(hintsOf(curvyDay, { loads: uneven })).toEqual([
      { kind: 'uneven', dayId: d5, operation },
    ]);
    expect(hintsOf(curvyDay, { loads: both })).toEqual([{ kind: 'long', dayId: d5, operation }]);
  });

  it('is not mentioned once it is over, nor for a sunset', () => {
    const at = (today) => hintsOf(FREE, { loads: long, today });
    const loads = [[d5, [{ kind: 'afterSunset', minutes: 30 }]]];

    expect(at('2027-06-07')).toHaveLength(1);
    expect(at('2027-06-08')).toEqual([]);
    expect(hintsOf(FREE, { loads })).toEqual([]);
  });
});

describe('a booking for another date', () => {
  const from = (dates) =>
    withStays(
      Object.fromEntries(
        Object.entries(dates).map(([stayId, bookedFrom]) => [
          stayId,
          { status: 'booked', bookedFrom, bookedNights: stayId === C ? 3 : 1 },
        ]),
      ),
      FREE,
    );
  const start = (date) => ({ kind: 'setStartDate', date });

  it('moves the whole trip', () => {
    expect(hintsOf(from({ [C]: '2027-06-03' }))).toEqual([
      { kind: 'otherDate', stayId: C, operation: start('2027-06-02') },
    ]);
    expect(hintsOf(from({ [C]: '2027-06-06', [T]: '2027-06-09' }))).toEqual([
      { kind: 'otherDate', stayId: C, operation: start('2027-06-05') },
    ]);
  });

  it('is not said where that would break another booking', () => {
    expect(hintsOf(from({ [C]: '2027-06-03', [T]: '2027-06-07' }))).toEqual([]);
    expect(hintsOf(from({ [C]: '2027-06-03', [T]: '2027-06-08' }))).toEqual([]);
    const tooLong = withStays(
      { [T]: { bookedNights: 2 } },
      from({ [C]: '2027-06-03', [T]: '2027-06-07' }),
    );
    expect(hintsOf(tooLong)).toEqual([]);
    const tooShort = withDays(
      { [d6]: { end: { kind: 'stay', stayId: T } } },
      from({ [C]: '2027-06-03', [T]: '2027-06-07' }),
    );
    expect(hintsOf(tooShort)).toEqual([]);
  });

  it('is not said where the trip would have to start in the past', () => {
    const trip = from({ [C]: '2027-06-03' });

    expect(hintsOf(trip, { today: '2027-06-02' })).toHaveLength(1);
    expect(hintsOf(trip, { today: '2027-06-03' })).toEqual([]);
  });

  it('goes by the bookings still to come', () => {
    const trip = from({ [W]: '2027-06-03', [T]: '2027-06-08' });

    expect(hintsOf(trip)).toEqual([]);
    expect(hintsOf(trip, { today: '2027-06-04' })[0]).toMatchObject({ stayId: T });
  });
});

describe('a booking with too few nights', () => {
  it('takes a day of rest out', () => {
    expect(hintsOf(TRIP_BODY)).toEqual([
      { kind: 'tooFewNights', stayId: C, operation: { kind: 'removeDays', dayIds: [d3] } },
    ]);
  });

  it('takes out no more days than that', () => {
    const trip = withDays({ [d4]: { stops: [] } }, withStays({ [C]: { bookedNights: 2 } }));

    expect(hintsOf(trip)).toEqual([
      { kind: 'tooFewNights', stayId: C, operation: { kind: 'removeDays', dayIds: [d4] } },
    ]);
  });

  it('is not said where that is not enough or impossible', () => {
    const one = withStays({ [C]: { bookedNights: 1 } });

    expect(hintsOf(one)).toEqual([]);
    expect(hintsOf(withDays({ [d3]: { note: 'Museum' } }))).toEqual([]);
    expect(hintsOf(TRIP_BODY, { today: '2027-06-05' })).toEqual([]);
  });
});

describe('a night that is open', () => {
  const trip = withDays({ [d1]: { end: { kind: 'open' } }, [d5]: { end: { kind: 'open' } } }, FREE);
  const nights = (known) => hintsOf(trip, known).map(({ dayId }) => dayId);

  it('is said in the two weeks before the trip, with the dialog that helps', () => {
    expect(hintsOf(trip, { today: '2027-05-20' })[0]).toEqual({
      kind: 'openNight',
      dayId: d1,
      dialog: 'moveNight',
    });
    expect(nights({ today: '2027-05-20' })).toEqual([d1, d5]);
    expect(nights({ today: '2027-05-19' })).toEqual([]);
  });

  it('is said on the way for the nights still to come', () => {
    expect(nights({ today: '2027-06-04' })).toEqual([d5]);
  });

  it('is not said without a date, without the dialog, or on a skipped day', () => {
    const { startDate, ...undated } = trip;
    const skipped = withDays({ [d5]: { skipped: true } }, trip);

    expect(startDate).toBeDefined();
    expect(hintsOf(undated, { today: '2027-06-01' })).toEqual([]);
    expect(nights({ today: '2027-06-01', features: [] })).toEqual([]);
    expect(hintsOf(skipped, { today: '2027-06-01' })).toHaveLength(1);
  });
});

describe('a booking nobody needs', () => {
  it('is to be cancelled, and then marked as cancelled', () => {
    const trip = withStays(
      { [W]: { status: 'toCancel' }, [T]: { status: 'booked' } },
      withDays({ [d1]: { end: { kind: 'open' } }, [d5]: { end: { kind: 'open' } } }, FREE),
    );

    expect(hintsOf(trip)).toEqual([
      { kind: 'unused', stayId: T, operation: status(T, 'toCancel') },
      { kind: 'toCancel', stayId: W, operation: status(W, 'cancelled') },
    ]);
  });
});

it('the most pressing comes first', () => {
  const trip = withStays(
    { [T]: { status: 'toCancel' } },
    withDays({ [d1]: { curvy: true, stops: [] }, [d5]: { end: { kind: 'open' }, curvy: true } }),
  );
  const loads = [
    [d1, [{ kind: 'uneven', seconds: 1, medianSeconds: 1 }]],
    [d4, [{ kind: 'long', seconds: 1 }]],
    [d2, [{ kind: 'afterCheckIn', minutes: 5 }]],
  ];

  expect(hintsOf(trip, { loads, today: '2027-06-01' }).map(({ kind }) => kind)).toEqual([
    ...['afterCheckIn', 'tooFewNights', 'long', 'openNight', 'toCancel', 'uneven'],
  ]);
});
