'use strict';

// The API and the app read a trip by the same rules, and the API takes whatever the app makes of one.

const path = require('node:path');
const { collectionSaveSchema, newCollectionSchema } = require('../../src/lib/collection');
const { toCollectionSummary } = require('../../src/lib/collectionResponse');
const { MAX_ROUTE_POINTS } = require('../../src/lib/plannedRouteResponse');
const { dayRoutesOf } = require('../../src/lib/routeFingerprint');
const { readDays } = require('../../src/lib/trip');
const tripSchema = require('../../src/lib/tripSchema');
const tripHelperSchema = require('../../src/lib/tripHelperSchema');
const { DESCRIPTION_MAX_LENGTH, NAME_MAX_LENGTH } = require('../../src/lib/validation');
const {
  DAY_IDS,
  STAY_IDS,
  STOP_IDS,
  TRIP_BODY,
  TRIP_HELPERS,
  TRIP_ID,
  TRIP_LINE_ID,
  TRIP_SAVE_ID,
  fullTripBody,
  tripDocument,
} = require('../fixtures/trips');

const LIB = path.join(__dirname, '../../../frontend/src/lib');
const rules = (name) => import(path.join(LIB, `${name}.js`));
const id = (number) => `00000009-0000-4000-8000-${String(number).padStart(12, '0')}`;
const problemsOf = (trip) =>
  collectionSaveSchema.safeParse({ saveId: TRIP_SAVE_ID, revision: 1, collection: trip }).error
    ?.issues ?? [];

const PLACE = { name: 'Inn', lat: 48.5, lon: 7.4 };
const { d1, d2, d3, d4, d5, d6 } = DAY_IDS;
const { W, C, T } = STAY_IDS;
const { a, b } = STOP_IDS;

test('the trips themselves pass', () => {
  expect(problemsOf(TRIP_BODY)).toEqual([]);
  expect(problemsOf(fullTripBody())).toEqual([]);
});

test('the list names a trip as the app does while it is changed', async () => {
  const { summaryOfTrip } = await rules('offlineTrip');
  const [first, ...others] = TRIP_BODY.days;
  const days = [{ ...first, title: 'Out', tourIds: [id(1)] }, ...others];
  const trip = tripDocument({ days, archived: true });
  const dayRoutes = dayRoutesOf(trip);
  const routes = dayRoutes.map(({ routeId }) => ({ routeId, distanceKm: 100.1 }));
  const listed = await toCollectionSummary(trip, {
    userId: 'u1',
    signUrl: async () => 'signed',
    toursById: new Map([[id(1), { id: id(1), images: [{ id: id(2) }] }]]),
    distanceKm: 5 * 100.1,
  });
  const summary = summaryOfTrip({ collection: trip, dayRoutes, routes }, { photoUrl: 'signed' });

  expect(summary).toStrictEqual(listed);
  // Compared as text there.
  expect(Object.keys(summary)).toEqual(Object.keys(listed));
});

test('a new trip and a copy pass', async () => {
  const [{ newTrip, tripBody }, { copyTrip }, { withHotels }] = await Promise.all(
    ['tripOperations', 'tripCopies', 'tripHotels'].map(rules),
  );
  const made = newTrip({
    id: TRIP_ID,
    name: 'New',
    start: PLACE,
    startDate: '',
    firstDayId: id(1),
  });
  let count = 0;
  const newId = () => {
    count += 1;
    return id(count);
  };
  const copy = copyTrip(tripDocument(TRIP_HELPERS), { id: TRIP_ID, name: 'Copy', newId });

  const end = { kind: 'place', ...PLACE };
  const slept = withHotels(
    { ...made, days: [1, 2].map((day) => ({ ...made.days[0], id: id(day), end })) },
    newId,
  );

  for (const trip of [made, copy, slept]) {
    expect(problemsOf(tripBody(trip))).toEqual([]);
    expect(newCollectionSchema.safeParse(trip).success).toBe(true);
  }
});

test('what every builder makes of the example passes', async () => {
  const [{ applyOperations }, changes, blocks, copies, turning] = await Promise.all(
    ['tripOperations', 'tripChanges', 'tripBlocks', 'tripCopies', 'tripTurning'].map(rules),
  );
  const stop = { id: id(1), ...PLACE };
  const stay = { ...stop, address: '', note: '', status: 'idea' };
  const idea = { ...stop, note: 'Closed on Mondays' };
  const planB = { stops: [{ ...stop, id: id(2) }], curvy: false };
  const line = {
    ...TRIP_BODY,
    days: TRIP_BODY.days.with(4, { ...TRIP_BODY.days[4], lineId: TRIP_LINE_ID }),
  };
  const withDay = (index, more) => ({
    ...TRIP_BODY,
    days: TRIP_BODY.days.with(index, { ...TRIP_BODY.days[index], ...more }),
  });
  const withIdea = { ...TRIP_BODY, ideas: [idea] };
  const withStay = (more) => ({ ...TRIP_BODY, stays: [...TRIP_BODY.stays, { ...stay, ...more }] });
  const day = (dayId) => ({ dayId });
  const helped = { ...TRIP_BODY, ...TRIP_HELPERS };
  const { list, costs, papers } = TRIP_HELPERS;
  const EUR = { amount: 5, currency: 'EUR' };

  /** `[name of the builder, what it takes, the trip if it is not the example]` */
  const calls = {
    ...changes,
    ...blocks,
    ...copies,
    ...turning,
  };
  const cases = [
    ['rename', { name: 'Alps' }],
    ['describeTrip', { description: '' }],
    ['setStartDate', { date: '' }],
    ['setStart', { start: PLACE }],
    ['setDefaults', { defaults: { curvy: true } }],
    ['setCalendarSequence', { calendarSequence: 2 }],
    ['addIdea', { idea }],
    ['changeIdea', { ideaId: id(1), unset: ['lat', 'lon'] }, withIdea],
    ['removeIdea', { ideaId: id(1) }, withIdea],
    ['changeStop', { stopId: a, changes: { visitMinutes: 5 } }],
    ['removeStop', { stopId: a }],
    ['stopToIdeas', { stopId: a }],
    ['insertStop', { dayId: d1, stop, index: 0 }],
    ['moveStop', { stopId: a, toDayId: d2, index: 0 }],
    ['ideaToStop', { ideaId: id(1), dayId: d1, index: 0 }, withIdea],
    ['setNight', { dayId: d5, stay, scope: 'run' }],
    ['setEnd', { dayId: d2, end: { kind: 'place', ...PLACE }, scope: 'run' }],
    ['addStay', { stay: { ...stay, alternativeTo: T } }],
    ['removeStay', { stayId: id(1) }, withStay()],
    ['editStay', { stayId: C, changes: PLACE, newStayId: id(1) }],
    ['chooseAlternative', { stayId: id(1) }, withStay({ alternativeTo: W })],
    [
      'setDaySettings',
      {
        dayId: d2,
        settings: { curvy: true, motorwayKm: 5, avoidTolls: true, avoid: [{ lat: 1, lon: 1 }] },
      },
    ],
    ['skipDay', day(d2)],
    ['restoreDay', day(d2), withDay(1, { skipped: true })],
    ['removeDay', day(d2), withDay(1, { note: 'Fill up' })],
    ['setPlanB', { dayId: d1, planB }],
    ['swapPlanB', day(d1), withDay(0, { planB })],
    ['makeMovable', { dayId: d5, stops: [stop] }, line],
    ['reverseDay', day(d2)],
    ['takeRestDays', { dayId: d2, count: 1 }],
    ['setRestDays', { dayId: d1, count: 1, newId: () => id(1) }],
    ['addDay', { newDayId: id(1) }],
    ['addLoopDay', { dayId: d3, newDayId: id(1) }],
    ['moveDay', { dayId: d4, toIndex: 2 }],
    ['moveDayOut', { dayId: d4, toIndex: 4, as: 'loop' }],
    ['splitDay', { dayId: d2, at: { stopId: b }, newDayId: id(1), newStayId: id(2) }],
    ['joinDays', day(d1)],
    ['duplicateDay', { dayId: d5, newId: () => id(1) }],
    ['tickStop', { stopId: a }],
    ['untickStop', { stopId: a }, withDay(0, { done: [a] })],
    ['skipStops', { dayId: d1, stopIds: [a] }],
    ['putStopsBack', { dayId: d1, stopIds: [a] }, withDay(0, { skippedStops: [a] })],
    ['addTours', { dayId: d1, tourIds: [id(1)] }],
    ['removeTours', { tourIds: [id(1)] }, withDay(0, { tourIds: [id(1)] })],
    ['addNote', { dayId: d1, text: 'Fog on the pass' }],
    ['endTrip', day(d1)],
    ['addListItems', { items: [{ id: id(1), text: 'Oil', group: 'Bike' }] }],
    ['changeListItem', { itemId: list[0].id, changes: { text: 'Oil', group: '' } }, helped],
    ['removeListItems', { itemIds: list.map((item) => item.id) }, helped],
    ['tickListItem', { itemId: list[0].id }, helped],
    ['untickListItem', { itemId: list[1].id }, helped],
    ['renameListGroup', { group: 'Tools', name: 'Bike' }, helped],
    ['setCostSettings', { changes: { people: 2, litresPer100Km: 5, pricePerLitre: EUR } }],
    ['addCost', { cost: { id: id(1), name: 'Ferry', planned: EUR } }],
    ['changeCost', { costId: costs.lines[0].id, changes: { paid: EUR } }, helped],
    ['removeCost', { costId: costs.lines[0].id }, helped],
    ['setPaid', { line: { id: id(1), name: 'Inn', stayId: C, paid: EUR } }],
    ['setPaid', { line: { id: id(1), name: '', isFuel: true } }, helped],
    ['addPaper', { paper: { id: id(1), name: 'Ticket', url: 'https://ferry.example' } }],
    ['changePaper', { paperId: papers[0].id, changes: { name: 'Ticket' } }, helped],
    ['removePaper', { paperId: papers[0].id }, helped],
    ['reverseTrip', undefined],
    ['reverseTrip', undefined, withDay(5, { end: { kind: 'stay', stayId: T } })],
  ];

  for (const [name, values, trip = TRIP_BODY] of cases) {
    const operation = calls[name](trip, values);
    const { document, skipped } = applyOperations(trip, [operation]);
    expect({ name, skipped, problems: problemsOf(document) }).toEqual({
      name,
      skipped: [],
      problems: [],
    });
  }
  const tested = new Set([...cases.map(([name]) => name), 'copyTrip']);
  expect(Object.keys(calls).filter((name) => !tested.has(name))).toEqual([]);
  expect(d6).toBe(TRIP_BODY.days[5].id);
});

const withDays = (trip, changes) => ({
  ...trip,
  days: trip.days.map((day) => ({ ...day, ...changes[day.id] })),
});
const OPEN = { kind: 'open' };
const HARBOUR = { name: 'Harbour', lat: 43.1, lon: 5.9 };

test.each([
  ['the example', TRIP_BODY],
  ['31 days', fullTripBody()],
  ['a trip without a date', { ...TRIP_BODY, startDate: undefined }],
  ['a skipped day', withDays(TRIP_BODY, { [d3]: { skipped: true } })],
  ['a skipped first day', withDays(TRIP_BODY, { [d1]: { skipped: true } })],
  ['open nights', withDays(TRIP_BODY, { [d2]: { end: OPEN }, [d6]: { end: OPEN } })],
  [
    'a morning elsewhere than the night',
    { ...TRIP_BODY, stays: TRIP_BODY.stays.map((stay) => ({ ...stay, wakeUpAt: HARBOUR })) },
  ],
  [
    'lines',
    withDays(TRIP_BODY, {
      [d2]: { lineId: TRIP_LINE_ID, stops: [], end: OPEN },
      [d5]: { lineId: id(3), stops: [] },
    }),
  ],
  [
    'motorways of its own',
    withDays(TRIP_BODY, {
      [d1]: { motorwayKm: 0 },
      [d2]: { motorwayKm: 30 },
      [d4]: { motorwayAt: 'both' },
      [d6]: { motorwayAt: 'start' },
    }),
  ],
  [
    'one ride alone',
    { ...TRIP_BODY, days: [{ ...TRIP_BODY.days[0], end: { kind: 'place', ...PLACE } }] },
  ],
])('both sides read %s alike', async (_title, trip) => {
  const app = await rules('tripDays');
  const dates = app.dayDates(trip);
  const readByApp = app.readDays(trip).map(({ day, from, to, kind }) => {
    const { motorwayKm, motorwayAt } = { ...app.inheritedSettings(trip, day.id), ...day };
    const isCalculated = ['ride', 'loop'].includes(kind) && !day.lineId;
    return {
      ...{ dayId: day.id, kind, from, to, date: dates.get(day.id) },
      // Without a motorway it makes no difference where it would be.
      ...(isCalculated && { motorway: motorwayKm > 0 ? [motorwayKm, motorwayAt] : [] }),
    };
  });
  const readByApi = readDays(trip).map(({ dayId, kind, from, to, date, wish }) => ({
    ...{ dayId, kind, from, to, date },
    ...(wish && { motorway: wish.motorwayKm > 0 ? [wish.motorwayKm, wish.motorwayAt] : [] }),
  }));

  expect(readByApp).toEqual(readByApi);
});

// Else the app would show the route of a day as it was before the change.
test('a route that the app takes for known is the one the API names', async () => {
  const { createDayRoutes } = await rules('tripRoutes');
  const [first, second] = TRIP_BODY.days;
  const changes = [
    { curvy: true },
    { transfer: true },
    { motorwayKm: 0 },
    { motorwayKm: 30 },
    { motorwayKm: 30, motorwayAt: 'end' },
    { avoid: [PLACE] },
    { avoidTolls: true },
    { avoidFerries: true },
    { transfer: true, avoidFerries: true },
    { stops: [] },
    { stops: [], lineId: TRIP_LINE_ID },
    { stops: [], lineId: id(3) },
    { end: { kind: 'place', ...PLACE } },
    { title: 'Another name', departMinute: 500, breakMinutes: 5 },
  ];
  const trips = [
    TRIP_BODY,
    { ...TRIP_BODY, startDate: undefined },
    { ...TRIP_BODY, start: PLACE },
    { ...TRIP_BODY, defaults: { ...TRIP_BODY.defaults, avoidTolls: true } },
    { ...TRIP_BODY, stays: TRIP_BODY.stays.map((stay) => ({ ...stay, wakeUpAt: HARBOUR })) },
    { ...TRIP_BODY, days: [second, first, ...TRIP_BODY.days.slice(2)] },
    ...changes.map((change) => withDays(TRIP_BODY, { [d2]: change })),
  ];
  const known = createDayRoutes();
  known.learnTrip(TRIP_BODY, { dayRoutes: dayRoutesOf(TRIP_BODY) });

  for (const trip of trips) {
    const named = new Map(dayRoutesOf(trip).map(({ dayId, routeId }) => [dayId, routeId]));
    const taken = [...known.routesOf(trip)].filter(([, { routeId }]) => routeId);
    expect(taken.map(([dayId]) => [dayId, named.get(dayId)])).toEqual(
      taken.map(([dayId, { routeId }]) => [dayId, routeId]),
    );
  }
});

describe('a trip in a file from somebody else', () => {
  const area = { countryCode: 'FR', regionCodes: ['FR-68'] };
  const stop = { id: id(10), ...PLACE, ...area, visitMinutes: 5, through: true, filledUp: true };
  const avoided = { avoidTolls: true, avoidFerries: false };
  const roads = {
    ...{ motorwayKm: 5, motorwayAt: 'both', curvy: true, avoid: [{ lat: 1, lon: 1 }] },
    ...avoided,
  };
  const stay = { id: id(11), ...PLACE, address: 'Lane 1', note: 'Ring', status: 'booked' };
  const day = { id: id(12), title: 'One', note: 'Coat', end: { kind: 'stay', stayId: id(11) } };
  // Every field there is, so that each is tried with every value.
  const COMPLETE = {
    ...TRIP_BODY,
    ...TRIP_HELPERS,
    start: { ...TRIP_BODY.start, ...area },
    defaults: { ...TRIP_BODY.defaults, fuelRangeKm: 280, ...avoided },
    days: [
      {
        ...day,
        ...roads,
        ...{ stops: [stop], departMinute: 500, breakMinutes: 5, transfer: true, optional: true },
        planB: { ...roads, stops: [{ ...stop, id: id(13) }] },
      },
      { ...day, id: id(14), stops: [], lineId: id(15), end: { kind: 'place', ...PLACE, ...area } },
      { ...day, id: id(16), stops: [], skipped: true, end: { kind: 'open' } },
      { ...day, id: id(17), stops: [], end: { kind: 'start' } },
    ],
    stays: [
      {
        ...stay,
        ...{ bookedFrom: '2027-06-03', bookedNights: 1, phone: '+49 1', website: 'https://a.eu' },
        ...{ checkInFromMinute: 900, checkInUntilMinute: 1200, checkOutUntilMinute: 600 },
        price: { amount: 80, currency: 'EUR' },
        wakeUpAt: { ...HARBOUR, ...area },
        ...area,
      },
      { ...stay, id: id(18), alternativeTo: id(11) },
    ],
    ideas: [{ id: id(19), ...PLACE, note: 'Closed' }],
  };
  const EUR_50 = { amount: 50, currency: 'EUR' };
  const VALUES = [
    ...[undefined, null, true, false, '', 'x', 'x'.repeat(200), 'x'.repeat(201), 'x'.repeat(2001)],
    ...[-181, -1, 0, 0.5, 1, 20, 21, 24, 25, 42, 43, 90, 91, 120, 121, 1439, 1440, 1441, 1_000_001],
    ...['FR', 'FR-68', ['FR-68', 'FR-68'], EUR_50],
    ...['2027-06-31', '1999-12-31', '2100-12-31', 'eur', 'http://a.eu', 'https://u:p@a.eu', 'open'],
    ...[[], {}, [{}], id(10), id(11), id(18), { toString: {} }],
  ];

  /** Every place in it where a value could be another one: a path of keys. */
  const pathsIn = (value) =>
    typeof value === 'object'
      ? [
          ...(Array.isArray(value) ? [] : [['unknownField']]),
          ...Object.entries(value).flatMap(([key, held]) => [
            [key],
            ...pathsIn(held).map((path) => [key, ...path]),
          ]),
        ]
      : [];

  function changedAt(value, [key, ...rest], replacement) {
    const copy = Array.isArray(value) ? [...value] : { ...value };
    copy[key] = rest.length > 0 ? changedAt(copy[key], rest, replacement) : replacement;
    if (copy[key] === undefined) delete copy[key];
    return Array.isArray(copy) ? copy.filter(() => true) : copy;
  }

  test('is held to the very shape the API takes', async () => {
    const { isTripShape } = await rules('tripShape');
    const paths = pathsIn(COMPLETE);
    const differing = paths.flatMap((path) =>
      VALUES.flatMap((value) => {
        const trip = changedAt(COMPLETE, path, value);
        const isTaken = problemsOf(trip).length === 0;
        // Every id is replaced as the file is read, so there it may be any text.
        const isRenamed = /(?:^id|Id|To)$/.test(path.at(-1)) && !isTaken && isTripShape(trip);
        return isTripShape(trip) === isTaken || isRenamed ? [] : [[path.join('.'), value]];
      }),
    );

    expect(isTripShape(COMPLETE)).toBe(true);
    expect(problemsOf(COMPLETE)).toEqual([]);
    expect(paths.length).toBeGreaterThan(100);
    expect(differing).toEqual([]);
  }, 30_000); // every field with every value: thousands of trips, seconds under a parallel run
});

test('the limits are the same', async () => {
  const { MAX_TRIP_DAYS, MAX_ROUTE_DAYS, MAX_DAY_STOPS, MAX_TRIP_STAYS } = tripSchema;
  const { MAX_TRIP_IDEAS, MAX_AVOIDED, MAX_DAY_TOURS, FUEL_RANGE_KM } = tripSchema;
  const { MAX_LIST_ITEMS, MAX_COST_LINES, MAX_PAPERS, MAX_PEOPLE, MAX_LITRES_PER_100_KM } =
    tripHelperSchema;
  const limits = { ...(await rules('tripLimits')) };
  const longestTexts = (length) =>
    problemsOf({
      ...TRIP_BODY,
      ideas: Array.from({ length: 50 }, (_, index) => ({
        ...{ id: id(index), name: 'x' },
        note: 'x'.repeat(Math.floor((length + index) / 50) - 1),
      })),
    });
  const written = tripSchema
    .textsOfTrip(TRIP_BODY)
    .reduce((sum, text) => sum + (text?.length ?? 0), 0);

  expect(limits).toEqual({
    ...{ MAX_TRIP_DAYS, MAX_ROUTE_DAYS, MAX_DAY_STOPS, MAX_TRIP_STAYS, MAX_TRIP_IDEAS },
    MAX_AVOIDED,
    MAX_DAY_TOURS,
    ...{ MAX_LIST_ITEMS, MAX_COST_LINES, MAX_PAPERS, MAX_PEOPLE, MAX_LITRES_PER_100_KM },
    FUEL_RANGE_KM,
    MAX_LINE_POINTS: MAX_ROUTE_POINTS,
    MAX_NAME_LENGTH: NAME_MAX_LENGTH,
    MAX_NOTE_LENGTH: DESCRIPTION_MAX_LENGTH,
    MAX_TRIP_CHARACTERS: expect.any(Number),
  });
  expect(longestTexts(limits.MAX_TRIP_CHARACTERS - written)).toEqual([]);
  expect(longestTexts(limits.MAX_TRIP_CHARACTERS - written + 1)).not.toEqual([]);
});
