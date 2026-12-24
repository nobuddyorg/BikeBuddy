'use strict';

const { apiRoute } = require('../lib/functionsApp');
const authMiddleware = require('../middleware/authMiddleware');
const { readJsonBody } = require('../lib/jsonBody');
const system = require('../lib/system');
const { placeLookupSchema } = require('../lib/placeLookupSchema');
const { PlacesUnavailableError } = require('../lib/nominatim');
const { refuseOverRate } = require('../lib/rateLimit');
const { ERROR_KEYS, unauthorized, error } = require('../lib/http');

const RETRY_AFTER_OUTAGE_SECONDS = '30';

async function answerLookup(lookup, { places, warn }) {
  try {
    return { status: 200, jsonBody: { places: await places.findPlaces(lookup) } };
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
    rateLimiter = system.placeLookupRateLimiter,
    places = system.places,
    now = system.currentTime,
    warn = console.warn,
  } = {},
) {
  const user = await authenticate(request);
  if (!user) return unauthorized();
  const throttled = refuseOverRate(rateLimiter, {
    userId: user.userId,
    now: now(),
    errorKey: ERROR_KEYS.placeRateLimited,
  });
  if (throttled) return throttled;

  const lookup = placeLookupSchema.safeParse(await readJsonBody(request));
  if (!lookup.success) return error(400, ERROR_KEYS.placeInvalid);
  return answerLookup(lookup.data, { places, warn });
}

apiRoute('LookUpPlaces', {
  methods: ['post'],
  route: 'places/lookup',
  /* v8 ignore next */
  handler: (request) => lookUpPlaces(request),
});

module.exports = { lookUpPlaces };
