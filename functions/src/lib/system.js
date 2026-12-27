// @ts-check
'use strict';

const { randomUUID } = require('node:crypto');
const db = require('./db');
const { geocodingSettings, overpassSettings } = require('./geocodingSettings');
const { isStoredAdmin } = require('./loadAdmin');
const { createNominatimClient, placesSwitchedOff } = require('./nominatim');
const { createOverpassClient, nearbySwitchedOff } = require('./overpass');
const {
  createRateLimiter,
  uploadRateLimits,
  uploadByteLimits,
  collectionSaveLimits,
  mapLoadLimits,
  exportLimits,
  requestLimits,
  ROUTE_PLAN_LIMITS,
  PLACE_LOOKUP_LIMITS,
  FULL_UPLOAD_BYTES,
  SMALL_UPLOAD_BYTES,
  ROLE_CHECK_LIMITS,
} = require('./rateLimit');
const { createRequestGate } = require('./requestGate');
const { createRiderSlots } = require('./riderSlots');
const { routingUrl } = require('./routingUrl');
const { createValhallaClient } = require('./valhalla');

// The real clock and id source; handlers take them as defaulted collaborators.
const currentTime = () => new Date();
const newId = () => randomUUID();

// One upload budget for tour and photo uploads, shared by both handlers in this instance (#549).
const uploadRateLimiter = createRateLimiter(uploadRateLimits(process.env));
// One more by size, for the riders with the full space and for everybody else (riderAllowance.js).
const uploadByteLimiters = {
  full: createRateLimiter(uploadByteLimits(process.env, FULL_UPLOAD_BYTES)),
  small: createRateLimiter(uploadByteLimits(process.env, SMALL_UPLOAD_BYTES)),
};

// Taken by authMiddleware, so no authenticated route is without it.
const requestGate = createRequestGate({
  requests: createRateLimiter(requestLimits(process.env)),
  roleChecks: createRateLimiter(ROLE_CHECK_LIMITS),
  isAdmin: (userId) => isStoredAdmin(db.usersContainer(), userId),
});

const collectionSaveRateLimiter = createRateLimiter(collectionSaveLimits(process.env));

const mapLoadRateLimiter = createRateLimiter(mapLoadLimits(process.env));

// Each running export holds the rider's whole account in memory.
const exportRateLimiter = createRateLimiter(exportLimits(process.env));
const exportSlots = createRiderSlots(1);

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
const overpass = overpassSettings(process.env);
const placesNearby = overpass.enabled ? createOverpassClient(overpass) : nearbySwitchedOff;

// One plan is several requests to the shared server, so one rider must not fill its queue.
const planSlots = createRiderSlots(1);
// The planner needs two: a search while the name of a tapped stop is looked up.
const lookupSlots = createRiderSlots(2);

module.exports = {
  currentTime,
  newId,
  uploadRateLimiter,
  uploadByteLimiters,
  requestGate,
  collectionSaveRateLimiter,
  mapLoadRateLimiter,
  exportRateLimiter,
  exportSlots,
  routePlanRateLimiter,
  routing,
  placeLookupRateLimiter,
  places,
  placesNearby,
  planSlots,
  lookupSlots,
};
