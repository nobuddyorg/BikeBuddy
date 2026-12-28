'use strict';

const { z } = require('zod');
const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { loadRider } = require('../lib/admittedRider');
const { readJsonBody } = require('../lib/jsonBody');
const { routeOf } = require('../lib/motorwayAllowance');
const { toRouteLine } = require('../lib/plannedRouteResponse');
const { avoiding } = require('../lib/roadsToAvoid');
const { answerFromRouting } = require('../lib/routePlanning');
const system = require('../lib/system');
const { stopSchema } = require('../lib/validation');
const { ERROR_KEYS, error } = require('../lib/http');

const positionSchema = z.strictObject(stopSchema.shape);
const roadsBetweenSchema = z.strictObject({
  from: positionSchema,
  to: positionSchema,
  motorways: z.boolean(),
  avoidTolls: z.boolean().optional(),
  avoidFerries: z.boolean().optional(),
});

async function answerRoads(request, { findRoutes }) {
  const wish = roadsBetweenSchema.safeParse(await readJsonBody(request));
  if (!wish.success) return error(400, ERROR_KEYS.routeInvalid);
  const { from, to, motorways, ...avoided } = wish.data;
  const routes = await avoiding(
    findRoutes,
    avoided,
  )({ stops: [from, to], motorways, alternatives: true });
  const alternatives = routes.map((legs) => toRouteLine(routeOf(legs)));
  return { status: 200, jsonBody: { alternatives } };
}

// Stores nothing: both places go to the routing server without anything that names the rider.
async function findAlternatives(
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
    work: () => answerRoads(request, routing),
  });
}

apiRoute('FindAlternatives', {
  methods: ['post'],
  route: 'routes/alternatives',
  /* v8 ignore next */
  handler: (request) => findAlternatives(request),
});

module.exports = { findAlternatives };
