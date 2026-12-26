'use strict';

const { z } = require('zod');
const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { loadRider } = require('../lib/admittedRider');
const { toFullRoute, dayRouteIn } = require('../lib/dayRoute');
const { tripRouteStore } = require('../lib/dayRouteStore');
const { ERROR_KEYS, error } = require('../lib/http');
const { readJsonBody } = require('../lib/jsonBody');
const { lineDay } = require('../lib/lineDay');
const { loadOwnedCollection } = require('../lib/ownedCollection');
const { planDay } = require('../lib/planDay');
const { MAX_ROUTE_POINTS } = require('../lib/plannedRouteResponse');
const { refuseOverRate } = require('../lib/rateLimit');
const { lineFingerprint, fingerprintOf } = require('../lib/routeFingerprint');
const { answerFromRouting } = require('../lib/routePlanning');
const system = require('../lib/system');
const { routeDays } = require('../lib/trip');
const { stopSchema } = require('../lib/validation');

const LOWEST_METRES = -500;
const HIGHEST_METRES = 9000;

const lineSchema = z
  .strictObject({
    lineId: z.uuid(),
    points: z
      .array(z.tuple([stopSchema.shape.lat, stopSchema.shape.lon]))
      .min(2)
      .max(MAX_ROUTE_POINTS),
    heights: z.array(z.int().min(LOWEST_METRES).max(HIGHEST_METRES)).max(MAX_ROUTE_POINTS),
  })
  .refine(({ points, heights }) => heights.length === 0 || heights.length === points.length);
/** Either a day of the stored trip, or a line to keep for a day that names it. */
const wantedRouteSchema = z.union([z.strictObject({ dayId: z.uuid() }), lineSchema]);

const collectionNotFound = () => error(404, ERROR_KEYS.collectionNotFound);

/** The trip a rider named, by the way every request of theirs goes; `userId` is the token's. */
async function loadOwnTrip(request, { collectionsContainer, ...riderStores }) {
  const rider = await loadRider(request, riderStores);
  if (rider.response) return rider;
  // Not authenticated twice, which would count as two requests.
  const authenticate = async () => rider.user;
  const guard = await loadOwnedCollection(request, { authenticate, collectionsContainer });
  if (guard.response) return guard;
  const { user, collection } = guard;
  if (collection.kind !== 'trip') return { response: collectionNotFound() };
  return { userId: user.userId, trip: collection };
}

/** Which route is asked for, and what it is made from: neither for a line that was not sent. */
function wantedRoute(trip, wanted) {
  if ('lineId' in wanted) return { fingerprint: lineFingerprint(wanted.lineId), line: wanted };
  const { dayId } = wanted;
  if (!trip.days.some(({ id }) => id === dayId)) {
    return { response: error(404, ERROR_KEYS.dayNotFound) };
  }
  const day = routeDays(trip).find((reading) => reading.dayId === dayId);
  if (!day) return { response: error(400, ERROR_KEYS.dayIncomplete) };
  return { fingerprint: fingerprintOf(day), wish: day.wish };
}

const routeResponse = (stored) => ({ status: 200, jsonBody: toFullRoute(stored) });

/** Nothing where one more route fits. Making room reads as much as the map does, and counts as it. */
async function refuseWithoutRoom(store, { userId, readRateLimiter, now }) {
  if (!(await store.isFull())) return undefined;
  const errorKey = ERROR_KEYS.collectionRateLimited;
  const throttled = refuseOverRate(readRateLimiter, { userId, now: now(), errorKey });
  if (throttled) return throttled;
  return (await store.makeRoom()) ? undefined : error(409, ERROR_KEYS.collectionRouteLimit);
}

/** Makes a route and stores it, if the rider has room for one more. */
async function answerNewRoute(store, { fingerprint, make, ...rider }) {
  const refusal = await refuseWithoutRoom(store, rider);
  if (refusal) return refusal;
  const stored = await store.store({ fingerprint, route: await make() });
  if (!stored) return collectionNotFound();
  return (await store.takeBackOverLimit(fingerprint))
    ? error(409, ERROR_KEYS.collectionRouteLimit)
    : routeResponse(stored);
}

/** The copy of a route the rider has already, or their own line: nothing is asked of anybody. */
function answerKnownRoute(store, { saveRateLimiter, ...route }) {
  const errorKey = ERROR_KEYS.collectionRateLimited;
  const { userId, now } = route;
  return (
    refuseOverRate(saveRateLimiter, { userId, now: now(), errorKey }) ??
    answerNewRoute(store, route)
  );
}

/**
 * The route of one day, from the server's own copy of the trip, so the browser cannot store an
 * invented one for a calculated day; or a line of the rider's own, which is never calculated.
 */
async function calculateDayRoute(
  request,
  {
    authenticate = authMiddleware.authenticate,
    deletionsContainer = db.deletionsContainer,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    collectionsContainer = db.collectionsContainer,
    collectionRoutesContainer = db.collectionRoutesContainer,
    rateLimiter = system.routePlanRateLimiter,
    saveRateLimiter = system.collectionSaveRateLimiter,
    readRateLimiter = system.mapLoadRateLimiter,
    planSlots = system.planSlots,
    routing = system.routing,
    now = system.currentTime,
    warn = console.warn,
  } = {},
) {
  const { response, userId, trip } = await loadOwnTrip(request, {
    authenticate,
    deletionsContainer,
    usersContainer,
    toursContainer,
    collectionsContainer,
    now,
  });
  if (response) return response;
  const wanted = wantedRouteSchema.safeParse(await readJsonBody(request));
  if (!wanted.success) return error(400, ERROR_KEYS.collectionInvalid);
  const { response: refusal, fingerprint, wish, line } = wantedRoute(trip, wanted.data);
  if (refusal) return refusal;

  const store = tripRouteStore({
    userId,
    collectionId: trip.id,
    collectionsContainer,
    collectionRoutesContainer,
    now,
  });
  const stored = await store.read(fingerprint);
  if (stored) return routeResponse(stored);
  const same = await store.findSame(fingerprint);
  const route = { userId, fingerprint, readRateLimiter, now };
  if (same || line) {
    const make = async () => (same ? dayRouteIn(same) : lineDay(line));
    return answerKnownRoute(store, { ...route, make, saveRateLimiter });
  }
  if (!wish) return error(400, ERROR_KEYS.dayLineMissing);
  return answerFromRouting(userId, {
    planSlots,
    rateLimiter,
    now,
    warn,
    work: () => answerNewRoute(store, { ...route, make: () => planDay(wish, routing) }),
  });
}

apiRoute('CalculateDayRoute', {
  methods: ['post'],
  route: 'collections/{collectionId}/routes',
  /* v8 ignore next */
  handler: (request) => calculateDayRoute(request),
});

module.exports = { calculateDayRoute, wantedRouteSchema };
