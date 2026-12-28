// @ts-check
'use strict';

const { z } = require('zod');
const { nameSchema, stopSchema, routeWishSchema, MAX_ROUTE_STOPS } = require('./validation');
const { MAX_OUTLINE_POINTS, MAX_ROUTE_POINTS } = require('./plannedRouteResponse');
const { simplifyToTarget } = require('./simplify');
const { PLAN_SCHEMA_VERSION } = require('./schemaVersion');

const MAX_PLANS_PER_USER = 100;

const pointSchema = z.tuple([stopSchema.shape.lat, stopSchema.shape.lon]);
const kilometreSchema = z.number().min(0);
const roadPartsSchema = z.array(z.tuple([kilometreSchema, kilometreSchema])).max(MAX_ROUTE_POINTS);
// What POST /routes/plan answers (plannedRouteResponse.js), sent back to be stored.
const calculatedRouteSchema = z.object({
  points: z.array(pointSchema).min(1).max(MAX_ROUTE_POINTS),
  distanceKm: z.number().min(0),
  durationSeconds: z.number().min(0),
  motorwayKm: z.number().min(0),
  withinMotorwayLimit: z.boolean(),
  hasToll: z.boolean().optional(),
  hasFerry: z.boolean().optional(),
  tolls: roadPartsSchema.optional(),
  ferries: roadPartsSchema.optional(),
});
const planSchema = routeWishSchema.extend({
  name: nameSchema,
  stops: z
    .array(stopSchema.extend({ name: nameSchema.optional() }))
    .min(2)
    .max(MAX_ROUTE_STOPS),
  route: calculatedRouteSchema.optional(),
});
// The app picks the id, so a save whose answer got lost can be sent again and is stored once.
const newPlanSchema = planSchema.extend({ id: z.uuid() });
// `updatedAt` as the rider opened the plan: a save over a newer one is refused.
const planChangeSchema = planSchema.extend({ updatedAt: z.iso.datetime() });

/** @typedef {z.infer<typeof planSchema>} Plan */

// The points lie beside `route`, so the list reads its figures without them.
/** @param {Plan} plan */
function storedFields({ route, ...plan }) {
  const { name, stops, motorwayKm, curvy, roundTrip, avoidTolls, avoidFerries } = plan;
  const fields = { name, stops, motorwayKm, curvy, roundTrip, avoidTolls, avoidFerries };
  if (!route) return fields;
  const { points, ...figures } = route;
  return { ...fields, route: figures, points };
}

/** @param {{ planId: string, userId: string, plan: Plan, createdAt: Date }} creation */
const newPlanDocument = ({ planId, userId, plan, createdAt }) => ({
  id: planId,
  userId,
  schemaVersion: PLAN_SCHEMA_VERSION,
  ...storedFields(plan),
  createdAt: createdAt.toISOString(),
  updatedAt: createdAt.toISOString(),
});

/**
 * Built anew from the request, so a route calculated for the old stops cannot survive.
 *
 * @param {{ id: string, userId: string, createdAt: string }} stored
 * @param {{ plan: Plan, updatedAt: Date }} change
 */
const changedPlanDocument = ({ id, userId, createdAt }, { plan, updatedAt }) => ({
  id,
  userId,
  schemaVersion: PLAN_SCHEMA_VERSION,
  ...storedFields(plan),
  createdAt,
  updatedAt: updatedAt.toISOString(),
});

// A projection, never a copy: system properties and userId stay server-side.
const toPlanResponse = (document) => ({
  id: document.id,
  name: document.name,
  stops: document.stops,
  motorwayKm: document.motorwayKm,
  curvy: document.curvy,
  roundTrip: document.roundTrip,
  avoidTolls: document.avoidTolls ?? false,
  avoidFerries: document.avoidFerries ?? false,
  ...(document.route && { route: { ...document.route, points: document.points } }),
  createdAt: document.createdAt,
  updatedAt: document.updatedAt,
});

// What the list and a save answer: neither payload grows with the route. Of the stops only what
// the rider can search for.
const toPlanSummaryResponse = ({ id, name, updatedAt, stops, route }) => ({
  id,
  name,
  updatedAt,
  places: stops.flatMap((stop) => stop.name ?? []),
  ...(route && { distanceKm: route.distanceKm, durationSeconds: route.durationSeconds }),
});

/** A plan of a collection: a row of the list with enough points to draw its line. @param {any} plan */
const toPlanOutlineResponse = ({ points = [], ...plan }) => ({
  ...toPlanSummaryResponse(plan),
  outline: simplifyToTarget(points, { targetCount: MAX_OUTLINE_POINTS }),
});

module.exports = {
  MAX_PLANS_PER_USER,
  planSchema,
  newPlanSchema,
  planChangeSchema,
  newPlanDocument,
  changedPlanDocument,
  toPlanResponse,
  toPlanSummaryResponse,
  toPlanOutlineResponse,
};
