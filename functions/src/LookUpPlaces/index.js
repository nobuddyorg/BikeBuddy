'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const db = require('../lib/db');
const { loadRider } = require('../lib/admittedRider');
const { readJsonBody } = require('../lib/jsonBody');
const system = require('../lib/system');
const { placeLookupSchema } = require('../lib/placeLookupSchema');
const { PlacesUnavailableError } = require('../lib/nominatim');
const { refuseOverRate, tooManyRequests } = require('../lib/rateLimit');
const { ERROR_KEYS, error } = require('../lib/http');

const RETRY_AFTER_OUTAGE_SECONDS = '30';
// The longest a lookup waits for its turn (lib/nominatim.js).
const RETRY_AFTER_WAITING_LOOKUPS_SECONDS = 5;

async function answerLookup(request, { places, warn }) {
  const lookup = placeLookupSchema.safeParse(await readJsonBody(request));
  if (!lookup.success) return error(400, ERROR_KEYS.placeInvalid);
  try {
    return { status: 200, jsonBody: { places: await places.findPlaces(lookup.data) } };
  } catch (failure) {
    if (!(failure instanceof PlacesUnavailableError)) throw failure;
    warn(failure.message);
    return {
      ...error(503, ERROR_KEYS.placesUnavailable),
      headers: { 'Retry-After': RETRY_AFTER_OUTAGE_SECONDS },
    };
  }
}

// POST, since a GET would put the search and the position into the logged request URLs.
async function lookUpPlaces(
  request,
  {
    authenticate = authMiddleware.authenticate,
    deletionsContainer = db.deletionsContainer,
    usersContainer = db.usersContainer,
    toursContainer = db.toursContainer,
    rateLimiter = system.placeLookupRateLimiter,
    lookupSlots = system.lookupSlots,
    places = system.places,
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
  const errorKey = ERROR_KEYS.placeRateLimited;
  return lookupSlots.run(userId, {
    refusal: tooManyRequests(errorKey, RETRY_AFTER_WAITING_LOOKUPS_SECONDS),
    work: async () =>
      refuseOverRate(rateLimiter, { userId, now: now(), errorKey }) ??
      answerLookup(request, { places, warn }),
  });
}

apiRoute('LookUpPlaces', {
  methods: ['post'],
  route: 'places/lookup',
  /* v8 ignore next */
  handler: (request) => lookUpPlaces(request),
});

module.exports = { lookUpPlaces };
