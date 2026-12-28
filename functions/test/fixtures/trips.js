'use strict';

// Trips as the app sends them, the example also as it is stored for `u1` and as both sides must read
// it, and routes of a day.

// `group` is the kind of thing and `number` its place there, so a failing test can be read.
const idOf = (group, number) =>
  `${String(group).padStart(8, '0')}-0000-4000-8000-${String(number).padStart(12, '0')}`;

const TRIP_ID = idOf(1, 1);
const TRIP_SAVE_ID = idOf(1, 2);
const TRIP_LINE_ID = idOf(1, 3);
const DAY_IDS = {
  d1: idOf(2, 1),
  d2: idOf(2, 2),
  d3: idOf(2, 3),
  d4: idOf(2, 4),
  d5: idOf(2, 5),
  d6: idOf(2, 6),
};
const STOP_IDS = {
  a: idOf(3, 1),
  b: idOf(3, 2),
  c: idOf(3, 3),
  e: idOf(3, 5),
  f: idOf(3, 6),
};
const STAY_IDS = { W: idOf(4, 1), C: idOf(4, 2), T: idOf(4, 3) };

const FRANKFURT = { name: 'Frankfurt am Main', lat: 50.1109, lon: 8.6821 };
const WISSEMBOURG = { lat: 49.037, lon: 7.946 };
const COLMAR = { lat: 48.0794, lon: 7.3585 };
const TITISEE = { lat: 47.902, lon: 8.148 };
const STOP_A = { id: STOP_IDS.a, name: 'Bad Dürkheim', lat: 49.4618, lon: 8.1724 };
const STOP_B = { id: STOP_IDS.b, name: 'Château du Haut-Barr', lat: 48.7246, lon: 7.339 };
const STOP_C = { id: STOP_IDS.c, name: 'Mont Sainte-Odile', lat: 48.4373, lon: 7.4049 };
const STOP_E = { id: STOP_IDS.e, name: 'Grand Ballon', lat: 47.901, lon: 7.098 };
const STOP_F = { id: STOP_IDS.f, name: 'Triberg', lat: 48.1307, lon: 8.234 };

const nightAt = (stayId) => ({ kind: 'stay', stayId });
const dayOf = ({ id, stops, end }) => ({ id, title: '', note: '', stops, end });
const TRIP_DEFAULTS = {
  departMinute: 540,
  breakMinutes: 20,
  motorwayKm: 20,
  curvy: false,
  longDayHours: 7,
};

// Three nights in Colmar with a rest day and a loop; its booking covers two of them.
const TRIP_BODY = {
  kind: 'trip',
  name: 'Vosges and Black Forest',
  description: 'Six days',
  startDate: '2027-06-03',
  start: FRANKFURT,
  defaults: TRIP_DEFAULTS,
  days: [
    dayOf({
      id: DAY_IDS.d1,
      stops: [{ ...STOP_A, visitMinutes: 30 }],
      end: nightAt(STAY_IDS.W),
    }),
    dayOf({ id: DAY_IDS.d2, stops: [STOP_B, STOP_C], end: nightAt(STAY_IDS.C) }),
    dayOf({ id: DAY_IDS.d3, stops: [], end: nightAt(STAY_IDS.C) }),
    dayOf({ id: DAY_IDS.d4, stops: [STOP_E], end: nightAt(STAY_IDS.C) }),
    dayOf({ id: DAY_IDS.d5, stops: [], end: nightAt(STAY_IDS.T) }),
    dayOf({ id: DAY_IDS.d6, stops: [STOP_F], end: { kind: 'start' } }),
  ],
  stays: [
    {
      id: STAY_IDS.W,
      name: 'Hotel at the Gate',
      address: 'Rue 1, Wissembourg',
      ...WISSEMBOURG,
      note: '',
      status: 'booked',
      bookedFrom: '2027-06-03',
      bookedNights: 1,
      phone: '+33 0 00 00 00 00',
      website: 'https://hotel.example/booking',
      checkInFromMinute: 900,
      checkInUntilMinute: 1230,
      checkOutUntilMinute: 660,
      price: { amount: 96, currency: 'EUR' },
    },
    {
      id: STAY_IDS.C,
      name: 'Hotel on the Canal',
      address: 'Quai 2, Colmar',
      ...COLMAR,
      note: 'Garage in the yard',
      status: 'booked',
      bookedFrom: '2027-06-04',
      bookedNights: 2,
    },
    {
      id: STAY_IDS.T,
      name: 'Hotel by the Lake',
      address: '',
      ...TITISEE,
      note: '',
      status: 'idea',
    },
  ],
  ideas: [],
  calendarSequence: 0,
};

/** What helps to plan it, with every field there is. */
const TRIP_HELPERS = {
  list: [
    { id: idOf(9, 1), text: 'Chain spray', group: 'Tools' },
    { id: idOf(9, 2), text: 'Passport', group: '', done: true },
  ],
  costs: {
    people: 2,
    litresPer100Km: 5.5,
    pricePerLitre: { amount: 1.85, currency: 'EUR' },
    lines: [
      { id: idOf(9, 3), name: 'Ferry', planned: { amount: 48, currency: 'CHF' } },
      {
        ...{ id: idOf(9, 4), name: 'Hotel at the Gate', stayId: STAY_IDS.W },
        paid: { amount: 98, currency: 'EUR' },
      },
      { id: idOf(9, 5), name: '', isFuel: true, paid: { amount: 31.4, currency: 'EUR' } },
    ],
  },
  papers: [{ id: idOf(9, 6), name: 'Ferry ticket', url: 'https://ferry.example/ticket?id=1' }],
};

const positionOf = ({ lat, lon }) => ({ lat, lon });
const wishFor = (places, changes = {}) => ({
  places: places.map(positionOf),
  motorwayKm: 0,
  motorwayAt: 'start',
  curvy: false,
  transfer: false,
  avoid: [],
  avoidTolls: false,
  avoidFerries: false,
  ...changes,
});

/** The example read day by day; `wish` is what its route is calculated from, for rides and loops. */
const TRIP_DAYS = [
  {
    dayId: DAY_IDS.d1,
    kind: 'ride',
    date: '2027-06-03',
    from: FRANKFURT,
    to: WISSEMBOURG,
    wish: wishFor([FRANKFURT, STOP_A, WISSEMBOURG], { motorwayKm: 20 }),
  },
  {
    dayId: DAY_IDS.d2,
    kind: 'ride',
    date: '2027-06-04',
    from: WISSEMBOURG,
    to: COLMAR,
    wish: wishFor([WISSEMBOURG, STOP_B, STOP_C, COLMAR]),
  },
  { dayId: DAY_IDS.d3, kind: 'rest', date: '2027-06-05', from: COLMAR, to: COLMAR },
  {
    dayId: DAY_IDS.d4,
    kind: 'loop',
    date: '2027-06-06',
    from: COLMAR,
    to: COLMAR,
    wish: wishFor([COLMAR, STOP_E, COLMAR]),
  },
  {
    dayId: DAY_IDS.d5,
    kind: 'ride',
    date: '2027-06-07',
    from: COLMAR,
    to: TITISEE,
    wish: wishFor([COLMAR, TITISEE]),
  },
  {
    dayId: DAY_IDS.d6,
    kind: 'ride',
    date: '2027-06-08',
    from: TITISEE,
    to: FRANKFURT,
    wish: wishFor([TITISEE, STOP_F, FRANKFURT], { motorwayKm: 20, motorwayAt: 'end' }),
  },
];

const numbersTo = (count) => Array.from({ length: count }, (_, index) => index + 1);
// A line of places 5 km apart going south-east, so that no two are the same.
const placeAt = (step) => ({
  lat: Number((50 - step * 0.03).toFixed(5)),
  lon: Number((7 + step * 0.04).toFixed(5)),
});

const FULL_TRIP_DAYS = 28;
const FULL_DAY_STOPS = 8;
const FULL_TRIP_STAYS = 60;
const PLACES_A_DAY = FULL_DAY_STOPS + 1;

/** 28 days that each ride over 8 stops to another booked hotel, with every list at its limit. */
function fullTripBody() {
  const nights = FULL_TRIP_DAYS - 1;
  return {
    ...TRIP_BODY,
    name: 'Four weeks',
    start: { name: 'Start', ...placeAt(0) },
    days: numbersTo(FULL_TRIP_DAYS).map((day) => ({
      id: idOf(5, day),
      title: `Day over the passes ${day}`,
      note: 'Fill up before the pass. '.repeat(8).trim(),
      stops: numbersTo(FULL_DAY_STOPS).map((stop) => ({
        id: idOf(6, day * 100 + stop),
        name: `Pass ${day}-${stop}`,
        ...placeAt((day - 1) * PLACES_A_DAY + stop),
        visitMinutes: 15,
      })),
      end: day <= nights ? nightAt(idOf(7, day)) : { kind: 'start' },
    })),
    stays: numbersTo(FULL_TRIP_STAYS).map((stay) => ({
      ...TRIP_BODY.stays[0],
      id: idOf(7, stay),
      name: `Hotel ${stay}`,
      ...placeAt(stay * PLACES_A_DAY),
      status: stay <= nights ? 'booked' : 'idea',
      ...(stay > nights && { alternativeTo: idOf(7, stay - nights > nights ? 1 : stay - nights) }),
    })),
    ideas: numbersTo(60).map((idea) => ({
      id: idOf(8, idea),
      name: `Idea ${idea}`,
      note: '',
      ...placeAt(300 + idea),
    })),
  };
}

const tripDocument = (overrides = {}) => ({
  ...TRIP_BODY,
  id: TRIP_ID,
  userId: 'u1',
  schemaVersion: 7,
  recentSaveIds: [],
  revision: 12,
  createdAt: '2027-01-01T10:00:00.000Z',
  updatedAt: '2027-01-02T10:00:00.000Z',
  ...overrides,
});

/** Day 1 of the example as it was calculated. */
const DAY_ROUTE = {
  distanceKm: 152.4,
  durationSeconds: 9000,
  motorwayKm: 18.7,
  withinMotorwayLimit: true,
  hasToll: false,
  hasFerry: false,
  tolls: [],
  ferries: [],
  hasTimeRestrictions: false,
  climbMetres: 640,
  highestMetres: 498,
  curviness: 41.5,
  checkpoints: [
    { pointIndex: 0, km: 0, seconds: 0 },
    { pointIndex: 2, km: 92.1, seconds: 5400 },
    { pointIndex: 4, km: 152.4, seconds: 9000 },
  ],
  profile: [
    [0, 112],
    [92.1, 132],
    [130, 498],
    [152.4, 160],
  ],
  outline: [
    [50.1109, 8.6821],
    [49.4618, 8.1724],
    [49.037, 7.946],
  ],
  points: [
    [50.1109, 8.6821],
    [49.8, 8.5],
    [49.4618, 8.1724],
    [49.2, 8],
    [49.037, 7.946],
  ],
};

/** As large as a day route can be, to measure bytes and request units with. */
function largestDayRoute() {
  const line = (count) =>
    numbersTo(count).map((step) => [
      Number((50 - step * 0.00037).toFixed(5)),
      Number((7 + step * 0.00041).toFixed(5)),
    ]);
  const checkpoints = numbersTo(10).map((place) => ({
    pointIndex: Math.round(((place - 1) * 4999) / 9),
    km: Number(((place - 1) * 33.3).toFixed(1)),
    seconds: (place - 1) * 2400,
  }));
  return {
    ...DAY_ROUTE,
    distanceKm: 299.7,
    durationSeconds: 21600,
    checkpoints,
    profile: numbersTo(200).map((step) => [Number((step * 1.4985).toFixed(1)), 400 + step]),
    outline: line(400),
    points: line(5000),
  };
}

module.exports = {
  TRIP_ID,
  TRIP_SAVE_ID,
  TRIP_LINE_ID,
  DAY_IDS,
  STOP_IDS,
  STAY_IDS,
  TRIP_BODY,
  TRIP_HELPERS,
  TRIP_DAYS,
  DAY_ROUTE,
  fullTripBody,
  tripDocument,
  largestDayRoute,
};
