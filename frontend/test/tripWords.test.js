import { beforeEach, describe, expect, it } from 'vitest';
import { formatDuration } from '../src/lib/format.js';
import { tripHints } from '../src/lib/tripHints.js';
import { IDS, smallTrip } from './smallTrip.js';
import { wordsIn } from './tripWords.setup.js';

const { RIDE_OUT, RIDE_HOME, HOTEL, OTHER_HOTEL } = IDS;
let words;

beforeEach(() => {
  words = wordsIn('en');
});
/** With the spaces of numbers and units as a reader sees them. */
const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

/** As this Node writes it: "min" or "mins". */
const lasting = (seconds) => plain(formatDuration(seconds, 'en-GB'));

describe('a refusal', () => {
  it('still is a sentence for a reason nobody has written one for', () => {
    expect(words.refusal('lastDay')).toBe('A trip has at least one day.');
    expect(words.refusal('something new')).toBe('Something went wrong. Please try again.');
  });
});

describe('a notice', () => {
  const noticed = (notice) => plain(words.notice({ dayId: RIDE_HOME, ...notice }, smallTrip()));

  it('names the day as it counts, and how much it is about', () => {
    expect(noticed({ kind: 'startsElsewhere', km: 12 })).toBe(
      'Day 3 starts 12 km from where the day before ended. The way there is now part of it.',
    );
    expect(noticed({ kind: 'stopsToIdeas', count: 1 })).toBe(
      'Day 3 has too many stops. 1 of them is now under ideas.',
    );
    expect(noticed({ kind: 'pointsLeftOut', kept: 5000, of: 9000 })).toBe(
      'The line of day 3 is very long. It is slightly simplified.',
    );
  });
});

describe('a hint', () => {
  const hintsOf = (trip, { loads = new Map(), fits = [], today = '2027-06-01' } = {}) => {
    const known = { trip, loads, fits };
    return tripHints({ ...known, today, features: ['moveNight'] }).map((hint) => {
      const { text, action } = words.hint(hint, known);
      return [plain(text), action];
    });
  };
  const loadOf = (load, dayId = RIDE_OUT) => new Map([[dayId, [load]]]);
  const fitOf = (booking) => [{ stayId: HOTEL, dayId: RIDE_OUT, booking }];
  const withDay = (index, changes) => {
    const { days } = smallTrip();
    return smallTrip({ days: days.with(index, { ...days[index], ...changes }) });
  };

  it('says how late the rider is, and when to leave instead', () => {
    const loads = loadOf({ kind: 'afterCheckIn', minutes: 50 });

    expect(hintsOf(smallTrip(), { loads })).toEqual([
      [`Hotel Sonne: you arrive ${lasting(3000)} after check-in ends.`, 'Leave at 08:00'],
    ]);
  });

  it('gives the day the start of the trip back by its time', () => {
    const loads = loadOf({ kind: 'afterCheckIn', minutes: 60 });

    expect(hintsOf(withDay(0, { departMinute: 600 }), { loads })[0][1]).toBe('Leave at 09:00');
  });

  it('says which day is long, and how to ride less', () => {
    const loads = loadOf({ kind: 'long', seconds: 30_600 });

    expect(hintsOf(smallTrip(), { loads })).toEqual([
      [`Day 1 is long: ${lasting(30_600)} riding.`, 'Make it a transfer day'],
    ]);
    expect(hintsOf(withDay(0, { stops: [] }), { loads })[0][1]).toBe('Fewer curves');
  });

  it('names the day it is about, whatever else is known of it and others', () => {
    const { days, stays } = smallTrip();
    const inn = { ...stays[1], name: 'Inn', status: 'booked' };
    const last = { ...days[3], end: { kind: 'stay', stayId: OTHER_HOTEL }, lineId: undefined };
    const trip = smallTrip({ days: days.with(3, last), stays: [stays[0], inn] });
    const loads = new Map([
      [RIDE_OUT, []],
      [
        RIDE_HOME,
        [
          { kind: 'afterSunset', minutes: 5 },
          { kind: 'afterCheckIn', minutes: 30 },
        ],
      ],
    ]);
    const late = { kind: 'otherDate', bookedFrom: '2027-06-07', arrives: '2027-06-06' };
    const fits = [
      { stayId: HOTEL, dayId: '', booking: { kind: 'notBooked' } },
      { stayId: OTHER_HOTEL, dayId: RIDE_HOME, booking: late },
    ];

    expect(hintsOf(trip, { loads, fits }).map(([text]) => text)).toEqual([
      `Inn: you arrive ${lasting(1800)} after check-in ends.`,
      'Inn: booked from Mon 7 Jun, you arrive on Sun 6 Jun.',
    ]);
  });

  it('gives up curves that are the day’s alone', () => {
    const loads = loadOf({ kind: 'uneven', seconds: 18_000, medianSeconds: 7200 });
    const { defaults } = smallTrip();
    const trip = {
      ...withDay(0, { stops: [], curvy: true }),
      defaults: { ...defaults, curvy: false },
    };

    expect(hintsOf(trip, { loads })).toEqual([
      [`Day 1 is much longer than the others: ${lasting(18_000)} riding.`, 'Fewer curves'],
    ]);
  });

  it('compares a booking with the trip', () => {
    const otherDate = { kind: 'otherDate', bookedFrom: '2027-06-05', arrives: '2027-06-04' };
    expect(hintsOf(smallTrip(), { fits: fitOf(otherDate) })).toEqual([
      ['Hotel Sonne: booked from Sat 5 Jun, you arrive on Fri 4 Jun.', 'Start on Sat 5 Jun'],
    ]);

    const tooFewNights = { kind: 'tooFewNights', booked: 1, needed: 2 };
    const untitled = withDay(1, { title: '' });
    expect(hintsOf(untitled, { fits: fitOf(tooFewNights) })).toEqual([
      ['Hotel Sonne: booked for 1 night, you stay 2 nights.', '1 rest day fewer'],
    ]);
  });

  it('follows a booking until it is cancelled', () => {
    const unused = [{ stayId: HOTEL, dayId: '', booking: { kind: 'unused' } }];
    expect(hintsOf(smallTrip(), { fits: unused })).toEqual([
      ['Hotel Sonne is booked, but you no longer sleep there.', 'Put under “Still to cancel”'],
    ]);

    const { stays } = smallTrip();
    const toCancel = { ...stays[1], name: 'Inn', status: 'toCancel' };
    expect(hintsOf(smallTrip({ stays: [stays[0], toCancel] }))).toEqual([
      ['Inn is still to be cancelled.', 'It is cancelled'],
    ]);
  });

  it('asks for an open night', () => {
    expect(hintsOf(withDay(3, { end: { kind: 'open' }, lineId: undefined }))).toEqual([
      ['Day 3: where will you sleep?', 'Choose'],
    ]);
  });

  it('is a sentence for a hotel without a name too', () => {
    const hint = { kind: 'toCancel', stayId: OTHER_HOTEL, dialog: 'moveNight' };
    const known = { trip: smallTrip(), loads: new Map(), fits: [] };

    expect(words.hint(hint, known).text).toBe('The hotel is still to be cancelled.');
  });

  /** Each with what its rule finds. */
  const FOUND = [
    [{ kind: 'storm', values: { gusts: 74.6 } }, 'Day 3: storm gusts of up to 75 km/h.'],
    [
      { kind: 'thunderstorm', values: { minute: 960 } },
      'Day 3: thunderstorms possible around 16:00.',
    ],
    [{ kind: 'ice', values: { minute: 540 } }, 'Day 3: snow or ice possible around 09:00.'],
    [
      { kind: 'slippery', values: { temperature: 2 } },
      'Day 3: about 2°C at the highest point, may be slippery.',
    ],
    [
      { kind: 'noWayRound' },
      'Day 3: according to OpenStreetMap, a road is closed at this time. No way round it was found.',
    ],
  ];

  it.each(FOUND)('about danger shows the day: %o', (hint, text) => {
    const known = { trip: smallTrip(), loads: new Map(), fits: [] };
    const said = words.hint({ dayId: RIDE_HOME, dialog: 'showDay', ...hint }, known);

    expect([plain(said.text), said.action]).toEqual([text, 'Show day 3']);
  });

  it('about a tank that does not last looks for a station', () => {
    const known = { trip: smallTrip(), loads: new Map(), fits: [] };
    const hint = { kind: 'fuelGap', dialog: 'findFuel', values: { distanceKm: 212 } };
    const { text, action } = words.hint({ dayId: RIDE_HOME, ...hint }, known);

    expect([plain(text), action]).toEqual([
      'Day 3: your range ends after 212 km.',
      'Find a station',
    ]);
  });

  it('about rain and closed roads names the change that helps', () => {
    const change = (changes) => ({ kind: 'changeDay', dayId: RIDE_OUT, changes, unset: [] });
    const known = { trip: smallTrip(), loads: new Map(), fits: [] };
    const said = (hint) => {
      const { text, action } = words.hint(hint, known);
      return [plain(text), action];
    };

    expect(
      said({
        ...{ kind: 'rain', dayId: RIDE_OUT, operation: change({ departMinute: 780 }) },
        values: { spells: [{ fromMinute: 670, toMinute: 720 }] },
      }),
    ).toEqual(['Day 1: rain on your way 11:10 to 12:00.', 'Leave at 13:00']);
    expect(
      said({
        ...{ kind: 'closedRoad', dayId: RIDE_OUT, values: { distanceKm: 38 } },
        operation: change({ avoid: [{ lat: 48, lon: 7 }] }),
      }),
    ).toEqual([
      'Day 1: according to OpenStreetMap, a road is closed at this time. Detour: 38 km.',
      'Go round it',
    ]);
    const operation = { kind: 'setStartDate', date: '2027-06-05' };
    expect(said({ kind: 'dryStart', operation, values: { date: '2027-06-05', count: 2 } })).toEqual(
      ['If you start on Sat 5 Jun, 2 more days look dry.', 'Start on Sat 5 Jun'],
    );
    expect(said({ kind: 'dryOrder', dayId: RIDE_OUT, operation: { kind: 'orderDays' } })).toEqual([
      'Hotel Sonne: in another order, the days there look drier.',
      'Change the order',
    ]);
  });
});

describe('a hotel', () => {
  const arrival = (fit) => plain(words.arrival(fit, 845));

  it('is reached in time or not', () => {
    expect(arrival({ kind: 'early', minutes: 55 })).toBe(
      `You arrive at about 14:05, ${lasting(3300)} before check-in.`,
    );
    expect(arrival({ kind: 'fits', minutes: 0 })).toBe('You arrive at about 14:05. That fits.');
    expect(arrival({ kind: 'tight', minutes: 20 })).toBe(
      `You arrive at about 14:05, only ${lasting(1200)} before check-in ends.`,
    );
    expect(arrival({ kind: 'late', minutes: 65 })).toBe(
      `You arrive at about 14:05, ${lasting(3900)} after check-in ends.`,
    );
    expect(arrival({ kind: 'unknown', minutes: 0 })).toBe('You arrive at about 14:05.');
  });

  it('is booked for the nights of the trip or not', () => {
    expect(words.booking({ kind: 'fits' })).toBe('The booking fits.');
    expect(words.booking({ kind: 'unused' })).toBe('Booked, but you no longer sleep here.');
    expect(
      words.booking({ kind: 'otherDate', bookedFrom: '2027-06-05', arrives: '2027-06-04' }),
    ).toBe('Booked from Sat 5 Jun, you arrive on Fri 4 Jun.');
    expect(words.booking({ kind: 'tooManyNights', booked: 3, needed: 1 })).toBe(
      'Booked: 3 nights. You stay: 1 night.',
    );
    expect(words.booking({ kind: 'tooFewNights', booked: 1, needed: 2 })).toBe(
      'Booked: 1 night. You stay: 2 nights.',
    );
    expect(words.booking({ kind: 'notBooked' })).toBe('');
    expect(words.booking({ kind: 'unknown' })).toBe('');
  });
});
