'use strict';

const { z } = require('zod');
const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { NOT_CHECKED } = require('../lib/closureAnswer');
const { checkClosures } = require('../lib/closures');
const { tripRouteStore } = require('../lib/dayRouteStore');
const { ERROR_KEYS, error } = require('../lib/http');
const { readJsonBody } = require('../lib/jsonBody');
const { loadOwnedTrip } = require('../lib/ownedTrip');
const { fingerprintOf } = require('../lib/routeFingerprint');
const { answerFromRouting } = require('../lib/routePlanning');
const system = require('../lib/system');
const { routeDays } = require('../lib/trip');

const wantedDaySchema = z.strictObject({ dayId: z.uuid() });

const inTwoDigits = (number) => String(number).padStart(2, '0');

/** `2027-06-03T09:00`, by the clock where the day starts. */
const departureOf = (date, minute) =>
  `${date}T${inTwoDigits(Math.floor(minute / 60))}:${inTwoDigits(minute % 60)}`;

/** The day with its date and all its route is made from, or why there is nothing to check. */
function datedDay(trip, dayId) {
  const day = trip.days.find(({ id }) => id === dayId);
  if (!day) return { response: error(404, ERROR_KEYS.dayNotFound) };
  if (!trip.startDate) return { response: error(400, ERROR_KEYS.dayUndated) };
  const reading = routeDays(trip).find((one) => one.dayId === dayId);
  if (!reading) return { response: error(400, ERROR_KEYS.dayIncomplete) };
  const { departMinute = trip.defaults.departMinute } = day;
  return { reading, departAt: departureOf(reading.date, departMinute) };
}

const answered = (answer) => ({ status: 200, jsonBody: answer });

/**
 * Whether a road of one day is closed at its date and hour, from the server's own copy of the trip.
 * The route that is stored says whether there is anything to ask the routing server about.
 */
async function checkDayClosures(
  request,
  {
    authenticate = authMiddleware.authenticate,
    deletionsContainer = db.deletionsContainer,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    collectionsContainer = db.collectionsContainer,
    collectionRoutesContainer = db.collectionRoutesContainer,
    rateLimiter = system.routePlanRateLimiter,
    planSlots = system.planSlots,
    routing = system.routing,
    now = system.currentTime,
    warn = console.warn,
  } = {},
) {
  const { response, userId, trip } = await loadOwnedTrip(request, {
    authenticate,
    deletionsContainer,
    usersContainer,
    toursContainer,
    collectionsContainer,
    now,
  });
  if (response) return response;
  const wanted = wantedDaySchema.safeParse(await readJsonBody(request));
  if (!wanted.success) return error(400, ERROR_KEYS.collectionInvalid);
  const { response: refusal, reading, departAt } = datedDay(trip, wanted.data.dayId);
  if (refusal) return refusal;

  const store = tripRouteStore({
    userId,
    collectionId: trip.id,
    collectionsContainer,
    collectionRoutesContainer,
    now,
  });
  const route = await store.read(fingerprintOf(reading));
  // Not calculated yet, or the rider's own line, of whose roads nothing is known.
  if (route?.hasTimeRestrictions === undefined) return answered(NOT_CHECKED);
  if (!route.hasTimeRestrictions) return answered({ closed: false });
  const { wish } = reading;
  return answerFromRouting(userId, {
    planSlots,
    rateLimiter,
    now,
    warn,
    work: async () =>
      answered(await checkClosures({ wish, points: route.points, departAt }, routing)),
  });
}

apiRoute('CheckClosures', {
  methods: ['post'],
  route: 'collections/{collectionId}/closures',
  /* v8 ignore next */
  handler: (request) => checkDayClosures(request),
});

module.exports = { checkDayClosures };
