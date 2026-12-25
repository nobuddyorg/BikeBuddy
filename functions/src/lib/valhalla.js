// @ts-check
'use strict';

const { setTimeout } = require('node:timers/promises');

const { decodePolyline } = require('./routeGeometry');

const REQUEST_TIMEOUT_MS = 10000;
// Fair use of the public server, which many apps share.
const REQUEST_INTERVAL_MS = 1000;
// Valhalla's src/exceptions.cc: too long, unconnected regions, no road nearby, no path.
const NO_ROUTE_ERROR_CODES = new Set([154, 170, 171, 442]);
const MAX_QUEUE_MS = 10000;
const ALTERNATIVES = 2;
// The direction of travel picks the right carriageway where a route is continued on a motorway.
const HEADING_TOLERANCE_DEGREES = 45;

/** No road route connects the stops, or a stop is nowhere near a road. */
class NoRouteError extends Error {}
/** The routing server is down, slow or refusing requests. */
class RoutingUnavailableError extends Error {}

/** @param {import('./planRoute').Stop} stop */
const toLocation = ({ lat, lon, heading }) => ({
  lat,
  lon,
  ...(heading !== undefined && { heading, heading_tolerance: HEADING_TOLERANCE_DEGREES }),
});

function requestBody({ stops, motorways, alternatives }) {
  return {
    locations: stops.map(toLocation),
    costing: 'motorcycle',
    costing_options: { motorcycle: { use_highways: motorways ? 1 : 0 } },
    directions_type: 'maneuvers',
    // Valhalla offers alternatives between two locations only.
    ...(alternatives && stops.length === 2 && { alternates: ALTERNATIVES }),
  };
}

/** @returns {import('./motorwayAllowance').Leg} */
function toLeg({ shape, maneuvers }) {
  const points = decodePolyline(shape);
  return {
    stretches: maneuvers.map((maneuver) => ({
      motorway: maneuver.highway === true,
      km: maneuver.length,
      seconds: maneuver.time,
      points: points.slice(maneuver.begin_shape_index, maneuver.end_shape_index + 1),
    })),
  };
}

const toRoutes = ({ trip, alternates = [] }) =>
  [trip, ...alternates.map((alternate) => alternate.trip)].map(({ legs }) => legs.map(toLeg));

/**
 * Spaces out the starts of requests; refuses one that would wait too long.
 *
 * @param {{ now: () => number, wait: (milliseconds: number) => Promise<unknown> }} clock
 */
function createPacer({ now, wait }) {
  let nextStartAt = 0;
  return async () => {
    const startAt = Math.max(now(), nextStartAt);
    const delay = startAt - now();
    if (delay > MAX_QUEUE_MS) throw new RoutingUnavailableError('too many requests are waiting');
    nextStartAt = startAt + REQUEST_INTERVAL_MS;
    if (delay > 0) await wait(delay);
  };
}

/** @param {() => Promise<Response>} send */
async function readAnswer(send) {
  try {
    const response = await send();
    return { status: response.status, body: await response.json() };
  } catch (failure) {
    throw new RoutingUnavailableError('the routing server did not answer', { cause: failure });
  }
}

/**
 * @param {{ url: string, clientId?: string, fetchRoute?: typeof fetch, now?: () => number,
 *   wait?: (milliseconds: number) => Promise<unknown> }} options `clientId` names the app to the
 *   public server, which asks published apps for it
 * @returns {{ findRoutes: import('./planRoute').FindRoutes }}
 */
function createValhallaClient({
  url,
  clientId,
  fetchRoute = fetch,
  now = Date.now,
  wait = setTimeout,
}) {
  const takeTurn = createPacer({ now, wait });

  async function findRoutes(request) {
    await takeTurn();
    const { status, body } = await readAnswer(() =>
      fetchRoute(`${url}/route`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // The operator's terms refuse a library's default User-Agent.
          ...(clientId && { 'X-Client-Id': clientId, 'User-Agent': clientId }),
        },
        body: JSON.stringify(requestBody(request)),
        // Riders' stops go to the configured host and no other.
        redirect: 'error',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }),
    );
    if (status === 200) return toRoutes(body);
    const failure = `the routing server answered ${status}, error ${body.error_code}`;
    if (NO_ROUTE_ERROR_CODES.has(body.error_code)) throw new NoRouteError(failure);
    throw new RoutingUnavailableError(failure);
  }

  return { findRoutes };
}

module.exports = { NoRouteError, RoutingUnavailableError, createValhallaClient };
