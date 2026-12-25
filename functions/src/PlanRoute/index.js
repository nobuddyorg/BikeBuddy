'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { loadRider } = require('../lib/admittedRider');
const { readJsonBody } = require('../lib/jsonBody');
const system = require('../lib/system');
const { routeWishSchema } = require('../lib/validation');
const { planRoute } = require('../lib/planRoute');
const { NoRouteError, RoutingUnavailableError } = require('../lib/valhalla');
const { toPlannedRouteResponse } = require('../lib/plannedRouteResponse');
const { refuseOverRate, tooManyRequests } = require('../lib/rateLimit');
const { ERROR_KEYS, error } = require('../lib/http');

const RETRY_AFTER_OUTAGE_SECONDS = '30';
const RETRY_AFTER_RUNNING_PLAN_SECONDS = 5;

function routingFailure(failure, warn) {
  if (failure instanceof NoRouteError) return error(400, ERROR_KEYS.routeNotFound);
  if (!(failure instanceof RoutingUnavailableError)) throw failure;
  warn(failure);
  return {
    ...error(503, ERROR_KEYS.routingUnavailable),
    headers: { 'Retry-After': RETRY_AFTER_OUTAGE_SECONDS },
  };
}

async function answerWish(request, { routing, warn }) {
  const wish = routeWishSchema.safeParse(await readJsonBody(request));
  if (!wish.success) return error(400, ERROR_KEYS.routeInvalid);
  try {
    const route = await planRoute(wish.data, routing);
    return { status: 200, jsonBody: toPlannedRouteResponse(route) };
  } catch (failure) {
    return routingFailure(failure, warn);
  }
}

// Stores nothing: the stops go to the routing server without anything that names the rider.
async function planRide(
  request,
  {
    authenticate = authMiddleware.authenticate,
    deletionsContainer = db.deletionsContainer,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    rateLimiter = system.routePlanRateLimiter,
    planSlots = system.planSlots,
    routing = system.routing,
    now = system.currentTime,
    warn = console.warn,
  } = {},
) {
  const guard = await loadRider(request, {
    authenticate,
    deletionsContainer,
    usersContainer,
    toursContainer,
    now,
  });
  if (guard.response) return guard.response;
  const { userId } = guard.user;
  const errorKey = ERROR_KEYS.routeRateLimited;
  return planSlots.run(userId, {
    refusal: tooManyRequests(errorKey, RETRY_AFTER_RUNNING_PLAN_SECONDS),
    work: async () =>
      refuseOverRate(rateLimiter, { userId, now: now(), errorKey }) ??
      answerWish(request, { routing, warn }),
  });
}

apiRoute('PlanRoute', {
  methods: ['post'],
  route: 'routes/plan',
  /* v8 ignore next */
  handler: (request) => planRide(request),
});

module.exports = { planRide };
