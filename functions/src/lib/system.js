// @ts-check
'use strict';

const { randomUUID } = require('node:crypto');
const { geocodingSettings } = require('./geocodingSettings');
const { createNominatimClient, placesSwitchedOff } = require('./nominatim');
const {
  createRateLimiter,
  uploadRateLimits,
  uploadByteLimits,
  ROUTE_PLAN_LIMITS,
  PLACE_LOOKUP_LIMITS,
} = require('./rateLimit');
const { routingUrl } = require('./routingUrl');
const { createValhallaClient } = require('./valhalla');

// The real clock and id source; handlers take them as defaulted collaborators.
const currentTime = () => new Date();
const newId = () => randomUUID();

// One upload budget for tour and photo uploads, shared by both handlers in this instance (#549).
const uploadRateLimiter = createRateLimiter(uploadRateLimits(process.env));
const uploadByteLimiter = createRateLimiter(uploadByteLimits(process.env));

const routePlanRateLimiter = createRateLimiter(ROUTE_PLAN_LIMITS);

// One client per instance, since it spaces out the requests to the shared public server.
const routing = createValhallaClient({
  url: routingUrl(process.env),
  clientId: process.env.ROUTING_CLIENT_ID,
});

const placeLookupRateLimiter = createRateLimiter(PLACE_LOOKUP_LIMITS);

// One client per instance here too, for its pace and its kept answers.
const geocoding = geocodingSettings(process.env);
const places = geocoding.enabled ? createNominatimClient(geocoding) : placesSwitchedOff;

// The riders this instance is planning a route for.
const ridersPlanning = new Set();

module.exports = {
  currentTime,
  newId,
  uploadRateLimiter,
  uploadByteLimiter,
  routePlanRateLimiter,
  routing,
  placeLookupRateLimiter,
  places,
  ridersPlanning,
};
