'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const { readJsonBody } = require('../lib/jsonBody');
const system = require('../lib/system');
const { routeWishSchema } = require('../lib/validation');
const { planRoute } = require('../lib/planRoute');
const { NoRouteError, RoutingUnavailableError } = require('../lib/valhalla');
const { toPlannedRouteResponse } = require('../lib/plannedRouteResponse');
const { refuseOverRate } = require('../lib/rateLimit');
const { ERROR_KEYS, unauthorized, error } = require('../lib/http');

const RETRY_AFTER_OUTAGE_SECONDS = '30';
const RETRY_AFTER_RUNNING_PLAN_SECONDS = '5';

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
    rateLimiter = system.routePlanRateLimiter,
    ridersPlanning = system.ridersPlanning,
    routing = system.routing,
    now = system.currentTime,
    warn = console.warn,
  } = {},
) {
  const user = await authenticate(request);
  if (!user) return unauthorized();
  // One plan is several requests to the shared server, so one rider must not fill its queue.
  if (ridersPlanning.has(user.userId)) {
    return {
      ...error(429, ERROR_KEYS.routeRateLimited),
      headers: { 'Retry-After': RETRY_AFTER_RUNNING_PLAN_SECONDS },
    };
  }
  const throttled = refuseOverRate(rateLimiter, {
    userId: user.userId,
    now: now(),
    errorKey: ERROR_KEYS.routeRateLimited,
  });
  if (throttled) return throttled;

  ridersPlanning.add(user.userId);
  try {
    return await answerWish(request, { routing, warn });
  } finally {
    ridersPlanning.delete(user.userId);
  }
}

apiRoute('PlanRoute', {
  methods: ['post'],
  route: 'routes/plan',
  /* v8 ignore next */
  handler: (request) => planRide(request),
});

module.exports = { planRide };
