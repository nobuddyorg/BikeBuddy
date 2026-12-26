import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { dayDates } from '../src/lib/tripDays.js';
import {
  isInReach,
  matchPlans,
  matchTours,
  nearestInTime,
  rideDate,
  ridesOfPlan,
} from '../src/lib/tourMatching.js';
import { distanceKm } from '../src/lib/earthDistance.js';
import { DAY_IDS, TRIP_BODY, TRIP_DAYS } from './trips.js';

const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;

const [KM_NORTH, KM_EAST] = [1 / 111.195, 1 / (111.195 * Math.cos((48.5 * Math.PI) / 180))];
const pairOf = ({ lat, lon }) => [lat, lon];
const lineBetween = (places) => places.map(pairOf);

/** As the crow flies from place to place, which is all these tests need of a road. */
const LINES = new Map(
  TRIP_DAYS.filter(({ wish }) => wish).map(({ dayId, wish }) => [dayId, lineBetween(wish.places)]),
);
const ROUTES = new Map(
  [...LINES].map(([dayId, outline]) => [dayId, { routeId: dayId, route: { outline } }]),
);
const DATES = new Map(TRIP_DAYS.map(({ dayId, date }) => [dayId, date]));
const DAY_BEFORE = '2027-06-02';

const beside = (points, km) => points.map(([lat, lon]) => [lat, lon + km * KM_EAST]);
const northOf = (points, km) => points.map(([lat, lon]) => [lat + km * KM_NORTH, lon]);
/** The piece of a leg between two shares of it. */
const pieceOf = ([[lat, lon], [toLat, toLon]], [from, to]) =>
  [from, to].map((share) => [lat + share * (toLat - lat), lon + share * (toLon - lon)]);

const ride = ({
  on,
  along = LINES.get(on),
  id = 'ride',
  date = DATES.get(on),
  parts = [along],
}) => ({
  id,
  date,
  parts,
});
const withDays = (changes) => ({
  ...TRIP_BODY,
  days: TRIP_BODY.days.map((day) => ({ ...day, ...changes[day.id] })),
});
const matchesOf = (tours, { trip = TRIP_BODY, routes = ROUTES } = {}) =>
  matchTours({ trip, dates: dayDates(trip), routes, tours });
/** `id kind day` of each. */
const told = (tours, known) =>
  matchesOf(tours, known).map(({ tourId, kind, dayId }) => `${tourId} ${kind} ${dayId}`);

describe('a ride and the days of a trip', () => {
  it('belong together on the same date and the same roads', () => {
    expect(matchesOf([ride({ on: d2 })])).toEqual([{ dayId: d2, tourId: 'ride', kind: 'fits' }]);
  });

  it('may belong together where the date is one off, before or after', () => {
    expect(told([ride({ on: d1, date: DAY_BEFORE })])).toEqual([`ride maybe ${d1}`]);
    expect(told([ride({ on: d2, date: DATES.get(d3) })])).toEqual([`ride maybe ${d2}`]);
    expect(told([ride({ on: d1, date: '2027-06-01' })])).toEqual([]);
    expect(told([ride({ on: d2, date: DATES.get(d4) })])).toEqual([]);
  });

  it('do not belong together elsewhere', () => {
    expect(told([ride({ on: d2, along: northOf(LINES.get(d2), 60) })])).toEqual([]);
  });

  it('do not without a date on either side, or without a line', () => {
    expect(told([ride({ on: d2, date: '' })])).toEqual([]);
    expect(told([ride({ on: d2, parts: [] })])).toEqual([]);
    expect(told([ride({ on: d2, parts: [[], []] })])).toEqual([]);
    expect(told([ride({ on: d2 })], { trip: { ...TRIP_BODY, startDate: undefined } })).toEqual([]);
    const skipped = withDays({ [d6]: { skipped: true } });
    expect(told([ride({ on: d6 })], { trip: skipped })).toEqual([]);
  });
});

describe('the same roads', () => {
  const straight = [
    [48.5, 7],
    [49.5, 7],
  ];
  const trip = {
    ...TRIP_BODY,
    start: { name: '', lat: 48.5, lon: 7 },
    days: [
      { ...TRIP_BODY.days[0], stops: [], end: { kind: 'place', name: '', lat: 49.5, lon: 7 } },
    ],
  };
  const fits = (along, planned = straight) =>
    told([ride({ on: d1, along })], {
      trip,
      routes: new Map([[d1, { routeId: 'r', route: { outline: planned } }]]),
    }).length === 1;
  const LONG_WAY_ROUND = [0.55, 1];

  it('are those within a kilometre', () => {
    const middle = pieceOf(straight, [0.2, 0.8]);
    // The meridians are a little closer together in the north.
    expect(fits(beside(middle, 0.98))).toBe(true);
    expect(fits(beside(middle, 1.05))).toBe(false);
  });

  it('are at least 60 of 100 steps of the shorter line', () => {
    const sharing = (share) => {
      const [from, to] = pieceOf(straight, [0.2, 0.2 + share / 2]);
      const [away, end] = beside(pieceOf(straight, [0.2 + share / 2, 0.7]), 30);
      return {
        parts: [
          [from, to],
          [away, end],
        ],
      };
    };
    const isMatch = (parts) =>
      told([ride({ on: d1, parts })], {
        trip,
        routes: new Map([[d1, { routeId: 'r', route: { outline: straight } }]]),
      }).length === 1;
    expect(isMatch(sharing(0.602).parts)).toBe(true);
    expect(isMatch(sharing(0.592).parts)).toBe(false);
  });

  it('may have hundreds of points', () => {
    const many = Array.from({ length: 300 }, (_, index) => [48.5 + index / 299, 7]);
    expect(fits(many.slice(50, 250), many)).toBe(true);
  });

  it('may be ridden the other way round', () => {
    expect(fits(pieceOf(straight, LONG_WAY_ROUND).toReversed())).toBe(true);
    expect(fits(straight.toReversed())).toBe(true);
  });

  it('count for half a day as for a ride that goes on far beyond it', () => {
    expect(fits(pieceOf(straight, [0.3, 0.4]))).toBe(true);
    expect(fits(pieceOf(straight, [-2, 3]))).toBe(true);
  });

  it('count there and back against one way', () => {
    const [from, to] = straight;
    expect(fits([from, to, from])).toBe(true);
    expect(fits(straight, [from, to, from])).toBe(true);
  });

  it('are measured along the line, not by its points', () => {
    // A hundred points in a car park, and one long leg on another road.
    const parked = Array.from({ length: 100 }, (_, index) => [48.9 + index / 1e6, 7]);
    const [, elsewhere] = beside(pieceOf(straight, [0, 0.4]), 40);
    expect(fits([...parked, elsewhere])).toBe(false);
  });

  it('are not found on the way between two parts, where nothing was ridden', () => {
    const [from, to] = pieceOf(straight, [0.2, 0.8]);
    const short = 0.002;
    const [atSide, besideIt] = beside([from, [from[0] + short, from[1]]], 40);
    const parts = [
      [from, [from[0] + short / 4, from[1]]],
      [to, [to[0] + short / 4, to[1]]],
      [atSide, besideIt],
    ];
    expect(
      told([ride({ on: d1, parts })], {
        trip,
        routes: new Map([[d1, { routeId: 'r', route: { outline: straight } }]]),
      }),
    ).toEqual([]);
  });

  it('cannot be told from a recorder that never moved', () => {
    const [[lat, lon]] = pieceOf(straight, [0.5, 1]);
    expect(
      fits([
        [lat, lon],
        [lat, lon],
      ]),
    ).toBe(false);
    expect(fits([[lat, lon]])).toBe(false);
  });
});

describe('the same start and end', () => {
  const [from, to] = [LINES.get(d5)[0], LINES.get(d5).at(-1)];
  // Over another pass, so that the line says nothing.
  const over = (start, end) => [start, [48.4, 8.3], end];
  const moved = ([lat, lon], km) => [lat + km * KM_NORTH, lon];

  it('are within ten kilometres, on whichever roads', () => {
    expect(told([ride({ on: d5, along: over(moved(from, 9.9), moved(to, 9.9)) })])).toHaveLength(1);
    expect(told([ride({ on: d5, along: over(moved(from, 10.1), to) })])).toEqual([]);
    expect(told([ride({ on: d5, along: over(from, moved(to, 10.1)) })])).toEqual([]);
  });

  it('are not the same turned round', () => {
    expect(told([ride({ on: d5, along: over(to, from) })])).toEqual([]);
  });

  it('are those of all parts of a ride', () => {
    const [start, middle, end] = over(from, to);
    expect(told([ride({ on: d5, parts: [[], [start, middle], [middle, end]] })])).toHaveLength(1);
  });

  it('are the places of the day while its route is missing, and of a day of rest', () => {
    expect(told([ride({ on: d5 })], { routes: new Map() })).toEqual([`ride fits ${d5}`]);
    const waiting = new Map([[d5, { routeId: '' }]]);
    expect(told([ride({ on: d5 })], { routes: waiting })).toEqual([`ride fits ${d5}`]);
    const round = over(from, moved(from, 1));
    expect(told([ride({ on: d3, along: round })])).toEqual([`ride fits ${d3}`]);
  });

  it('are not known of a day whose night is open', () => {
    const open = withDays({ [d1]: { end: { kind: 'open' } } });
    const routes = new Map();
    expect(told([ride({ on: d1 }), ride({ on: d2, id: 'next' })], { trip: open, routes })).toEqual(
      [],
    );
    // Its route ends at the last stop.
    const outline = LINES.get(d1);
    const known = { trip: open, routes: new Map([[d1, { routeId: 'r', route: { outline } }]]) };
    const elsewhere = [outline[0], [48.4, 9.5], outline.at(-1)];
    expect(told([ride({ on: d1, along: elsewhere })], known)).toEqual([`ride fits ${d1}`]);
  });
});

describe('several rides', () => {
  const [start, barr, odile, colmar] = LINES.get(d2);

  it('of one day are all offered, the one that follows it the longest first', () => {
    const errand = ride({ id: 'errand', on: d2, along: pieceOf([start, barr], [0, 0.1]) });
    const morning = ride({ id: 'morning', on: d2, along: [start, barr] });
    const afternoon = ride({ id: 'afternoon', on: d2, along: [barr, odile, colmar] });
    expect(told([errand, afternoon, morning])).toEqual([
      `afternoon fits ${d2}`,
      `morning fits ${d2}`,
      `errand fits ${d2}`,
    ]);
  });

  it('come in the order of the days', () => {
    const tours = [d5, d1, d2].map((on) => ride({ id: on, on }));
    expect(told(tours)).toEqual([d1, d2, d5].map((id) => `${id} fits ${id}`));
  });

  it('fill a day up to what it holds', () => {
    const tours = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ride({ id, on: d2 }));
    expect(told(tours)).toHaveLength(5);
    const holding = (tourIds) => withDays({ [d2]: { tourIds } });
    expect(told(tours.slice(0, 1), { trip: holding(['1']) })).toEqual([`a fits ${d2}`]);
    expect(told(tours, { trip: holding(['1', '2', '3']) })).toEqual([
      `a fits ${d2}`,
      `b fits ${d2}`,
    ]);
    expect(told(tours, { trip: holding(['1', '2', '3', '4', '5']) })).toEqual([]);
  });

  it('with a wrong date are no guess for a day that has its ride', () => {
    const late = ride({ id: 'late', on: d2, date: DATES.get(d3) });
    expect(told([late])).toEqual([`late maybe ${d2}`]);
    expect(told([late, ride({ on: d2 })])).toEqual([`ride fits ${d2}`]);
    expect(told([late], { trip: withDays({ [d2]: { tourIds: ['known'] } }) })).toEqual([]);
  });
});

describe('one ride', () => {
  it('over two days belongs to the day it began', () => {
    const along = [...LINES.get(d1), ...LINES.get(d2)];
    expect(told([ride({ on: d1, along })])).toEqual([`ride fits ${d1}`]);
    expect(told([ride({ on: d2, along })])).toEqual([`ride fits ${d2}`]);
  });

  it('between two days that both may be meant belongs to the one it follows longer', () => {
    const bothDays = [...LINES.get(d1), ...LINES.get(d2)];
    // The day between the two is one of rest, and this does not begin at its hotel.
    const between = ride({ on: d2, along: bothDays, date: DATES.get(d3) });
    expect(told([between])).toEqual([`ride maybe ${d2}`]);
    const longLoop = { routeId: 'long', route: { outline: bothDays } };
    const routes = new Map([...ROUTES, [d4, longLoop]]);
    expect(told([between], { routes })).toEqual([`ride maybe ${d4}`]);
  });

  it('is offered for one day at most, whatever it looks like', () => {
    const point = fc.tuple(
      fc.double({ min: 47, max: 51, noNaN: true }),
      fc.double({ min: 6, max: 9, noNaN: true }),
    );
    const tour = fc.record({
      id: fc.uuid(),
      date: fc.constantFrom('', '2020-01-01', DAY_BEFORE, ...DATES.values()),
      parts: fc.array(
        fc.oneof(fc.array(point, { maxLength: 6 }), fc.constantFrom(...LINES.values())),
        { maxLength: 3 },
      ),
    });
    fc.assert(
      fc.property(fc.uniqueArray(tour, { selector: ({ id }) => id, maxLength: 8 }), (tours) => {
        const matches = matchesOf(tours);
        const ids = matches.map(({ tourId }) => tourId);
        expect(new Set(ids).size).toBe(ids.length);
        for (const { tourId, dayId, kind } of matches) {
          const { date } = tours.find(({ id }) => id === tourId);
          const daysOff = Math.abs(Date.parse(date) - Date.parse(DATES.get(dayId))) / 86_400_000;
          expect(daysOff).toBe(kind === 'fits' ? 0 : 1);
        }
      }),
    );
  });
});

describe('the date of a ride', () => {
  const dateOf = (createdAt, { longitude = 8, offsetMinutes = 120 } = {}) =>
    rideDate({ createdAt, longitude, offsetMinutes });

  it('is that of the device, also around midnight', () => {
    expect(dateOf('2027-06-04T21:59:59.000Z')).toBe('2027-06-04');
    expect(dateOf('2027-06-04T22:00:00.000Z')).toBe('2027-06-05');
    expect(dateOf('2027-06-05T03:00:00.000Z', { longitude: -75, offsetMinutes: -240 })).toBe(
      '2027-06-04',
    );
  });

  it('is that of the place where the ride was far from the device', () => {
    // Half past five in the evening in Denver, looked at in Berlin.
    expect(dateOf('2027-06-04T23:30:00.000Z', { longitude: -105 })).toBe('2027-06-04');
    // Eight in the morning in Sydney.
    expect(dateOf('2027-06-04T22:00:00.000Z', { longitude: 151, offsetMinutes: 60 })).toBe(
      '2027-06-05',
    );
    // By the sun to the hour: -37° is two hours and 28 minutes behind.
    const longitude = -37;
    expect(dateOf('2027-06-05T01:59:00.000Z', { longitude })).toBe('2027-06-04');
    expect(dateOf('2027-06-05T02:00:00.000Z', { longitude })).toBe('2027-06-05');
  });

  it('takes the word of the device where its clock may well hold', () => {
    const [atMost, beyond] = [-30, -30.1];
    expect(dateOf('2027-06-04T22:30:00.000Z', { longitude: atMost })).toBe('2027-06-05');
    expect(dateOf('2027-06-04T22:30:00.000Z', { longitude: beyond })).toBe('2027-06-04');
  });
});

describe('a ride in reach of a trip', () => {
  const reaches = (date, trip = { startDate: '2027-06-03', dayCount: 6 }) =>
    isInReach(trip, { createdAt: date && `${date}T09:00:00.000Z` });

  it('began at most two days before or after it', () => {
    expect(['2027-05-31', '2027-06-01'].map((date) => reaches(date))).toEqual([false, true]);
    expect(['2027-06-10', '2027-06-11'].map((date) => reaches(date))).toEqual([true, false]);
  });

  it('is read the same from a date without a time', () => {
    const trip = { startDate: '2027-06-03', dayCount: 6 };
    const isReached = (createdAt) => isInReach(trip, { createdAt });
    expect(['2027-06-01', '2027-06-11'].map(isReached)).toEqual([true, false]);
  });

  it('needs a date, as the trip does', () => {
    expect(reaches(undefined)).toBe(false);
    expect(reaches('')).toBe(false);
    expect(reaches('2027-06-03', { dayCount: 6 })).toBe(false);
  });
});

describe('rides to choose from', () => {
  it('begin with those nearest in time', () => {
    const tours = ['2027-05-01', '2027-06-06', '2027-06-04', '2027-06-01', '2028-06-04'].map(
      (date) => ({ createdAt: `${date}T12:00:00Z` }),
    );
    const nearest = nearestInTime(tours, '2027-06-04').map(({ createdAt }) =>
      createdAt.slice(0, 10),
    );
    expect(nearest).toEqual(['2027-06-04', '2027-06-06', '2027-06-01', '2027-05-01', '2028-06-04']);
  });
});

describe('a ride and the planned routes of a collection', () => {
  const plan = (id, changes = {}) => ({ id, outline: LINES.get(d2), ...changes });
  const pairsOf = (plans, tours) =>
    matchPlans(plans, tours).map(({ planId, tourId }) => `${tourId} is ${planId}`);

  it('belong together on the same roads, whatever the date', () => {
    expect(matchPlans([plan('p')], [ride({ on: d2, date: '' })])).toEqual([
      { planId: 'p', tourId: 'ride' },
    ]);
    const elsewhere = northOf(LINES.get(d2), 60);
    expect(pairsOf([plan('p')], [ride({ on: d2, along: elsewhere })])).toEqual([]);
  });

  const WHOLE = [LINES.get(d2)[0], LINES.get(d2).at(-1)];
  const HOME = WHOLE[0];
  /** From home to a place so many kilometres north and east of it, and back a few kilometres beside the way there. */
  const loopTo = (north, east) => [
    HOME,
    [HOME[0] + north * KM_NORTH, HOME[1] + east * KM_EAST],
    [HOME[0] + (north + 5) * KM_NORTH, HOME[1] + (east + 5) * KM_EAST],
    HOME,
  ];

  it('are the route it follows the longest', () => {
    const plans = [
      plan('half', { outline: pieceOf(WHOLE, [0, 0.5]) }),
      plan('whole', { outline: WHOLE }),
      plan('part', { outline: pieceOf(WHOLE, [0, 0.7]) }),
    ];
    expect(pairsOf(plans, [ride({ along: WHOLE })])).toEqual(['ride is whole']);
    // Its ends are far from those of the ride: the road alone says so.
    expect(pairsOf(plans.slice(0, 1), [ride({ along: WHOLE })])).toEqual(['ride is half']);
  });

  it('need most of the route to be ridden, not a piece of it', () => {
    const along = (share) => [ride({ along: pieceOf(WHOLE, [0, share]) })];
    const plans = [plan('whole', { outline: WHOLE })];
    expect(pairsOf(plans, along(0.65))).toEqual(['ride is whole']);
    expect(pairsOf(plans, along(0.55))).toEqual([]);
    // The 60th of its hundred steps lies at 59.5 %, and as near as 1 km counts.
    const kmOfWhole = distanceKm(...WHOLE.map(([lat, lon]) => ({ lat, lon })));
    expect(pairsOf(plans, along(0.595 - 0.9 / kmOfWhole))).toEqual(['ride is whole']);
    expect(pairsOf(plans, along(0.595 - 1.1 / kmOfWhole))).toEqual([]);
  });

  it('may be another road to the same place, but no other round trip from home', () => {
    const detour = [WHOLE[0], [WHOLE[0][0] + 1, WHOLE[0][1]], WHOLE[1]];
    expect(pairsOf([plan('p', { outline: WHOLE })], [ride({ along: detour })])).toEqual([
      'ride is p',
    ]);
    const [north, east] = [loopTo(40, 0), loopTo(0, 40)];
    expect(pairsOf([plan('north', { outline: north })], [ride({ along: east })])).toEqual([]);
    expect(pairsOf([plan('north', { outline: north })], [ride({ along: north })])).toEqual([
      'ride is north',
    ]);
  });

  it('lead away once a ride that comes back cannot reach both ends', () => {
    const wayOf = (km) => [HOME, [HOME[0] + km * KM_NORTH, HOME[1]]];
    // Beside it all the way, and within 10 km of both ends.
    const beside5 = (km) => ride({ along: beside(wayOf(km), 5) });
    const matches = (km) => pairsOf([plan('p', { outline: wayOf(km) })], [beside5(km)]);
    expect(matches(20.1)).toEqual(['ride is p']);
    expect(matches(19.9)).toEqual([]);
  });

  it('are one ride for a route, the one that follows it the longest', () => {
    const rides = [
      ride({ along: pieceOf(WHOLE, [0, 0.7]), id: 'most' }),
      ride({ along: WHOLE, id: 'all' }),
      ride({ along: loopTo(-40, 0), id: 'other' }),
    ];
    const plans = [
      plan('part', { outline: pieceOf(WHOLE, [0, 0.4]) }),
      plan('whole', { outline: WHOLE }),
      plan('loop', { outline: loopTo(-40, 0) }),
    ];
    // Neither is asked about the part of it as well.
    expect(pairsOf(plans, rides).toSorted()).toEqual(['all is whole', 'other is loop']);
    expect(ridesOfPlan(plans[1], rides)).toEqual(['all', 'most']);
    expect(ridesOfPlan(plans[2], rides.slice(0, 2))).toEqual([]);
  });

  it('are none without a line on either side', () => {
    expect(
      pairsOf([plan('p', { outline: undefined }), plan('q', { outline: [] })], [ride({ on: d2 })]),
    ).toEqual([]);
    expect(pairsOf([plan('p')], [ride({ parts: [] }), ride({ parts: [[]] })])).toEqual([]);
    expect(pairsOf([plan('p')], [ride({ parts: [] }), ride({ on: d2, id: 'second' })])).toEqual([
      'second is p',
    ]);
  });
});
