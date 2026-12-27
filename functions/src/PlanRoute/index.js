'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { loadRider } = require('../lib/admittedRider');
const { readJsonBody } = require('../lib/jsonBody');
const system = require('../lib/system');
const { routeRequestSchema } = require('../lib/validation');
const { planRoute } = require('../lib/planRoute');
const { toPlannedRouteResponse } = require('../lib/plannedRouteResponse');
const { answerFromRouting } = require('../lib/routePlanning');
const { ERROR_KEYS, error } = require('../lib/http');

async function answerWish(request, routing) {
  const wish = routeRequestSchema.safeParse(await readJsonBody(request));
  if (!wish.success) return error(400, ERROR_KEYS.routeInvalid);
  const route = await planRoute(wish.data, routing);
  return { status: 200, jsonBody: toPlannedRouteResponse(route) };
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
  return answerFromRouting(guard.user.userId, {
    planSlots,
    rateLimiter,
    now,
    warn,
    work: () => answerWish(request, routing),
  });
}

apiRoute('PlanRoute', {
  methods: ['post'],
  route: 'routes/plan',
  /* v8 ignore next */
  handler: (request) => planRide(request),
});

module.exports = { planRide };
