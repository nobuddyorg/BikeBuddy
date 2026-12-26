'use strict';

// A trip from an assistant's answer to a calendar, as the app makes it: the frontend's rules on one
// side, the API on the other, and no screen between them.

const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { connectHarness } = require('./harness');

const FRONTEND = path.join(__dirname, '../../../frontend');
const MODULES = [
  ...['itineraryText', 'placeChain', 'tripImport', 'tripOperations', 'tripChanges', 'tripDays'],
  ...[
    'tripCopies',
    'tripHistory',
    'saveQueue',
    'routeQueue',
    'bookingText',
    'bookingFit',
    'daySchedule',
  ],
  ...['dayLoad', 'tripHints', 'calendarFile', 'tripGpx', 'gpxText', 'tripFile'],
];

const START_DATE = '2027-06-03';
const HOTEL_POSITION = { lat: 48.0777, lon: 7.358 };
const bookingFor = ({ until }) => `Booking confirmation
Hotel Example
Address: 1 Example Street, 68000 Colmar
Phone: +33 3 00 00 00 00
https://hotel.example/booking
Check-in: Friday 4 June 2027, from 15:00 to 22:00
Check-out: ${until} June 2027, until 11:00`;

let harness;
let app;
let answers;
let rider;
let english;

beforeAll(async () => {
  harness = await connectHarness();
  rider = harness.newUser();
  answers = await import(path.join(FRONTEND, 'test/itineraryAnswers.js'));
  const modules = await Promise.all(
    MODULES.map((name) => import(path.join(FRONTEND, `src/lib/${name}.js`))),
  );
  app = Object.assign({}, ...modules);
  english = await createTripFrom(answers.ENGLISH_ANSWER);
});

afterAll(async () => {
  await rider.api.deleteAccount();
});

const schedule = (callback, delayMs) => {
  const timer = setTimeout(callback, delayMs);
  return () => clearTimeout(timer);
};
const idsOf = (items) => items.map(({ id }) => id);
const readTrip = (id) => rider.api.readJson(`/collections/${id}`);

async function outcomeOf(response) {
  const body = await response.json();
  return response.ok ? { answer: body } : { status: response.status, problem: body.error };
}

/** The answer read, its places chosen among what a search finds, and a trip made of both. */
function tripFrom({ text, places }) {
  const { name, days, unread } = app.readItinerary(text);
  const candidates = days.flatMap((day) => day.places).map((place) => places[place]);
  const chosen = app.placeChain(candidates).map(({ place }) => place);
  const { start, ...made } = app.daysFromItinerary({ days, places: chosen }, { newId: randomUUID });
  const { notices, ...parts } = made;
  const empty = app.newTrip({
    ...{ id: randomUUID(), name, start },
    ...{ startDate: START_DATE, firstDayId: randomUUID() },
  });
  return { trip: { ...empty, ...parts }, unread, notices };
}

/** Asks for the routes that are not stored yet, one after the other; answers the days it asked for. */
async function askForMissingRoutes(id) {
  const { dayRoutes, routes } = await readTrip(id);
  const stored = routes.map(({ routeId }) => routeId);
  const missing = dayRoutes.filter(({ routeId }) => !stored.includes(routeId));
  const isSettled = (dayId) => ['', 'failed'].includes(queue.status(dayId).state);
  let settle;
  const settled = new Promise((resolve) => {
    settle = resolve;
  });
  const queue = app.createRouteQueue({
    ask: async ({ dayId }) => outcomeOf(await rider.api.askForRoute(id, { dayId })),
    schedule,
    onRoute: () => {},
    onChange: () => missing.every(({ dayId }) => isSettled(dayId)) && settle(),
  });
  queue.want(missing);
  await settled;
  return missing.map(({ dayId }) => dayId);
}

async function createTripFrom(answer) {
  const made = tripFrom(answer);
  const { dayRoutes } = await rider.api.createTrip(made.trip);
  return { ...made, dayRoutes, asked: await askForMissingRoutes(made.trip.id) };
}

/** A trip of its own for each test: a copy, which takes the routes over instead of asking for them. */
async function createRiddenTrip() {
  const { collection } = await readTrip(english.trip.id);
  const copy = app.copyTrip(collection, { id: randomUUID(), name: 'Copy', newId: randomUUID });
  await rider.api.createTrip({ ...copy, startDate: START_DATE });
  await askForMissingRoutes(copy.id);
  return copy.id;
}

/** The trip as an open page holds it, which saves its changes by itself. */
async function openTrip(id) {
  const { collection } = await readTrip(id);
  const queue = app.createSaveQueue({
    document: collection,
    send: async ({ saveId, revision, document }) =>
      outcomeOf(
        await rider.api.sendJson(`/collections/${id}`, {
          method: 'PUT',
          body: { saveId, revision, collection: app.tripBody(document) },
        }),
      ),
    reload: async () => ({ answer: (await readTrip(id)).collection }),
    applyOperations: app.applyOperations,
    schedule,
    newSaveId: randomUUID,
    isOffline: () => false,
    keep: () => {},
    onChange: () => {},
    onMerge: () => {},
  });
  return {
    current: () => queue.status().document,
    change: async (operation) => {
      expect(operation).not.toHaveProperty('refused');
      expect(queue.change(operation)).toBe(true);
      expect(await queue.flush()).toBe(true);
    },
  };
}

/** The hotel of a booking confirmation, for the night after the second day and the rest day there. */
function bookedNight(trip, { until }) {
  const { found, unclear } = app.readBooking(bookingFor({ until }), { today: '2026-12-25' });
  expect(unclear).toEqual({});
  const stay = { id: randomUUID(), ...HOTEL_POSITION, note: '', status: 'booked', ...found };
  return app.setNight(trip, { dayId: trip.days[1].id, stay, scope: 'run' });
}

/** What the page works out from the stored trip and its routes. */
async function assess(id) {
  const { collection: trip, dayRoutes, routes } = await readTrip(id);
  const routeOf = new Map(
    dayRoutes.map(({ dayId, routeId }) => [dayId, routes.find((one) => one.routeId === routeId)]),
  );
  const runs = app.nightsAt(trip);
  const medianSeconds = app.medianSeconds(routes);
  const days = app.routedDays(trip).map((day) => {
    const { departMinute, breakMinutes } = { ...trip.defaults, ...day };
    const route = routeOf.get(day.id);
    const times = app.daySchedule({
      checkpoints: route.checkpoints,
      visits: day.stops.map(({ visitMinutes = 0 }) => visitMinutes),
      ...{ departMinute, breakMinutes },
    });
    const run = runs.find(({ dayIds }) => dayIds[0] === day.id);
    const loads = app.dayLoad({
      ...{ route, schedule: times, longDayHours: trip.defaults.longDayHours, medianSeconds },
      stay: trip.stays.find((stay) => stay.id === run?.stayId),
    });
    return { dayId: day.id, route, arrivals: times.arrivals, loads };
  });
  const fits = trip.stays.map((stay) => ({
    stayId: stay.id,
    dayId: runs.find(({ stayId }) => stayId === stay.id)?.dayIds[0] ?? '',
    booking: app.bookingFit({ stay, runs }),
  }));
  const hints = app.tripHints({
    ...{ trip, fits, today: '2026-12-25', features: [] },
    loads: new Map(days.map(({ dayId, loads }) => [dayId, loads])),
  });
  return { trip, days, fits, hints };
}

const byDay = (days, valueOf) => new Map(days.map((day) => [day.dayId, valueOf(day)]));
const calendarOf = ({ trip, days }, previous = []) =>
  app.tripToCalendar(trip, {
    distances: byDay(days, ({ route }) => Math.round(route.distanceKm)),
    arrivals: byDay(days, ({ arrivals }) => arrivals),
    dayLabel: (number) => `Day ${number}`,
    distanceLabel: (km) => `${km} km`,
    stamp: '2026-12-25T10:00:00.000Z',
    previous,
  });

test.each([
  ['an English', () => english],
  ['a German', () => createTripFrom(answers.GERMAN_ANSWER)],
])(
  '%s answer becomes a stored trip with a route through all places of each riding day',
  async (_title, make) => {
    const { trip, unread, notices, dayRoutes, asked } = await make();

    const { collection, routes } = await readTrip(trip.id);
    const { kind, ideas, days, start } = collection;
    const riding = days.filter((_day, index) => index !== 2);
    expect({ kind, ideas, unread, notices }).toEqual({
      ...{ kind: 'trip', ideas: [], unread: [], notices: [] },
    });
    expect(app.readDays(collection).map((day) => day.kind)).toEqual([
      ...['ride', 'ride', 'rest', 'ride', 'ride', 'ride'],
    ]);
    expect(days.at(-1).end).toEqual({ kind: 'start' });
    // The Munster or Colmar of the Vosges, not a namesake elsewhere.
    expect(days[1].end.lat).toBeCloseTo(48.06, 1);
    expect(start.name).toBe('Limburg an der Lahn');
    expect(asked).toEqual(idsOf(riding));
    expect(dayRoutes.map(({ dayId }) => dayId)).toEqual(asked);
    expect(routes).toHaveLength(riding.length);
    for (const [index, { dayId, routeId }] of dayRoutes.entries()) {
      const route = routes.find((one) => one.routeId === routeId);
      const { stops } = days.find(({ id }) => id === dayId);
      const mayUseMotorway = index === 0 || index === dayRoutes.length - 1;
      expect(route.checkpoints).toHaveLength(stops.length + 2);
      expect(route.withinMotorwayLimit).toBe(true);
      expect(route.motorwayKm > 0).toBe(mayUseMotorway);
    }
  },
);

test('a hotel chosen from its booking asks for the days before and after it, and undo for none', async () => {
  const id = await createRiddenTrip();
  const page = await openTrip(id);
  const before = page.current();
  const history = app.remember([], { before, label: 'night', group: '', atMs: 0 });

  await page.change(bookedNight(before, { until: 6 }));
  const { collection, routes } = await readTrip(id);
  const askedAfterMove = await askForMissingRoutes(id);
  await page.change(app.undoStep(history, { document: page.current() }).operation);
  const askedAfterUndo = await askForMissingRoutes(id);

  expect(collection.stays).toEqual([
    {
      id: expect.any(String),
      ...HOTEL_POSITION,
      ...{ name: 'Hotel Example', address: '1 Example Street, 68000 Colmar', note: '' },
      ...{ status: 'booked', bookedFrom: '2027-06-04', bookedNights: 2 },
      ...{ phone: '+33 3 00 00 00 00', website: 'https://hotel.example/booking' },
      ...{ checkInFromMinute: 15 * 60, checkInUntilMinute: 22 * 60, checkOutUntilMinute: 11 * 60 },
    },
  ]);
  expect(routes).toHaveLength(3);
  expect(askedAfterMove).toEqual([before.days[1].id, before.days[3].id]);
  expect(askedAfterUndo).toEqual([]);
  expect((await readTrip(id)).collection).toMatchObject({ ...app.tripBody(before), revision: 3 });
});

test('a hint names a booking that is too short and how to settle it, and the calendar follows', async () => {
  const id = await createRiddenTrip();
  const page = await openTrip(id);
  await page.change(bookedNight(page.current(), { until: 5 }));
  await askForMissingRoutes(id);

  const booked = await assess(id);
  const [stay] = booked.trip.stays;
  const first = calendarOf(booked);
  await page.change(app.setCalendarSequence(page.current(), first));
  const hint = booked.hints.find(({ kind }) => kind === 'tooFewNights');
  await page.change(hint.operation);
  await askForMissingRoutes(id);
  const settled = await assess(id);
  const second = calendarOf(settled, first.entries);

  expect(booked.fits[0].booking).toEqual({ kind: 'tooFewNights', booked: 1, needed: 2 });
  for (const { route, arrivals } of booked.days) {
    const ridden = route.durationSeconds / 60;
    expect(arrivals[0]).toBe(9 * 60);
    expect(arrivals).toHaveLength(route.checkpoints.length);
    expect(arrivals.at(-1)).toBeGreaterThanOrEqual(Math.round(9 * 60 + ridden));
  }
  expect(settled.fits[0].booking).toEqual({ kind: 'fits' });
  expect(settled.hints.map(({ kind }) => kind)).not.toContain('tooFewNights');
  expect(settled.trip).toMatchObject({ calendarSequence: 1, revision: 4 });
  expect(settled.trip.days).toHaveLength(5);

  const uidsIn = ({ calendar }) =>
    [...calendar.matchAll(/^UID:(.+)@trip\r$/gm)].map(([, uid]) => uid);
  expect(uidsIn(first)).toEqual([...booked.days.map(({ dayId }) => dayId), `${stay.id}-1`]);
  expect(first.calendar).toContain('DTSTART:20270603T090000\r\n');
  expect(first.calendar).toContain(
    'DTSTART;VALUE=DATE:20270604\r\nDTEND;VALUE=DATE:20270606\r\nTRANSP:TRANSPARENT\r\nSUMMARY:Hotel Example\r\n',
  );
  expect(second.calendarSequence).toBe(2);
  expect(uidsIn(second)).toEqual(uidsIn(first));
  expect(second.calendar).toContain('DTEND;VALUE=DATE:20270605\r\nTRANSP:TRANSPARENT\r\n');
});

test('it leaves as a GPX the API reads as a ride, and as a file another rider saves', async () => {
  const id = await createRiddenTrip();
  const page = await openTrip(id);
  await page.change(bookedNight(page.current(), { until: 6 }));
  await askForMissingRoutes(id);
  const { trip, days } = await assess(id);
  const dayIds = days.map(({ dayId }) => dayId);
  const routes = new Map(
    await Promise.all(
      dayIds.map(async (dayId) => [dayId, await rider.api.createRoute(id, { dayId })]),
    ),
  );
  const dayLabel = (number) => `Day ${number}`;

  const whole = app.tripToGpx(trip, { dayIds, routes, dayLabel });
  const oneDay = app.tripToGpx(trip, { dayIds: dayIds.slice(0, 1), routes, dayLabel });
  const tourId = await rider.api.createTour({ name: 'Ridden', gpx: oneDay.gpx });
  const tour = await rider.api.readJson(`/tours/${tourId}`);
  const file = app.tripToFile(trip, {
    routes,
    include: { notes: false, prices: false, contacts: false },
    hiding: { homes: [], radiusKm: 5, shift: 0.5 },
  });
  const received = app.tripFromFile(file.text, { newId: randomUUID });
  const other = harness.newUser();
  const created = await other.api.createTrip({ ...received.trip, id: randomUUID() });
  await other.api.deleteAccount();

  expect(whole.missingDayIds).toEqual([]);
  expect(app.readGpx(whole.gpx).tracks.map(({ points }) => points)).toEqual(
    dayIds.map((dayId) => routes.get(dayId).points),
  );
  expect(tour.createdAt).toBe('2027-06-03T12:00:00.000Z');
  expect(received.needsStart).toBe(true);
  for (const secret of ['Limburg', 'bookedFrom', '+33 3', 'https://hotel.example']) {
    expect(file.text).not.toContain(secret);
  }
  expect(idsOf(received.trip.days).some((dayId) => idsOf(trip.days).includes(dayId))).toBe(false);
  // It starts at its first stop, so each day still has a route.
  expect(created.dayRoutes).toHaveLength(dayIds.length);
});
