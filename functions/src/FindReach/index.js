'use strict';

const { z } = require('zod');
const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { loadRider } = require('../lib/admittedRider');
const { readJsonBody } = require('../lib/jsonBody');
const { roundPoint } = require('../lib/plannedRouteResponse');
const { answerFromRouting } = require('../lib/routePlanning');
const { indicesToKeep } = require('../lib/simplify');
const system = require('../lib/system');
const { stopSchema } = require('../lib/validation');
const { ERROR_KEYS, error } = require('../lib/http');

// A third of the longest loop the app suggests, and room beyond it.
const MAX_MINUTES = 120;
const MAX_RING_POINTS = 500;

const reachWishSchema = z.strictObject({
  at: z.strictObject(stopSchema.shape),
  minutes: z.int().min(10).max(MAX_MINUTES),
});

async function answerReach(request, { findReach }) {
  const wish = reachWishSchema.safeParse(await readJsonBody(request));
  if (!wish.success) return error(400, ERROR_KEYS.routeInvalid);
  const ring = await findReach(wish.data);
  const kept = indicesToKeep(ring, { targetCount: MAX_RING_POINTS });
  return { status: 200, jsonBody: { ring: kept.map((index) => roundPoint(ring[index])) } };
}

// Stores nothing: the place goes to the routing server without anything that names the rider.
async function findReach(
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
    work: () => answerReach(request, routing),
  });
}

apiRoute('FindReach', {
  methods: ['post'],
  route: 'routes/reach',
  /* v8 ignore next */
  handler: (request) => findReach(request),
});

module.exports = { findReach };
