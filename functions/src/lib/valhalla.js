// @ts-check
'use strict';

const { setTimeout } = require('node:timers/promises');

const { z } = require('zod');

const { readCappedJson } = require('./cappedAnswer');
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
// Any road near a place that is only passed will do: on the very next one the line would turn back.
const PASSING_RADIUS_METERS = 200;
// Fine enough for a pass; a leg names its heights at every such step and at its end.
const HEIGHT_INTERVAL_METERS = 100;
// `date_time.type`: departure at the clock of the first place; the server moves it on along the way.
const DEPART_AT = 1;
// Valhalla's "unknown", and more than any road reaches.
const NO_HEIGHT_METERS = -500;
const MAX_HEIGHT_METERS = 9000;
// About a kilometre: enough to say how far one gets in an hour.
const REACH_DECIMALS = 2;
const REACH_GENERALIZE_METERS = 500;
const MAX_REACH_BYTES = 200_000;

/**
 * @typedef {import('./routeGeometry').Point} Point
 * @typedef {(wish: { at: { lat: number, lon: number }, minutes: number }) => Promise<Point[]>} FindReach
 *   the edge of what can be reached in that time without a motorway
 */

/** No road route connects the stops, or a stop is nowhere near a road. */
class NoRouteError extends Error {}
/** The routing server is down, slow or refusing requests. */
class RoutingUnavailableError extends Error {}

/** @param {import('./planRoute').Stop} stop */
const toLocation = ({ lat, lon, heading, through }) => ({
  lat,
  lon,
  ...(through && { type: 'through', radius: PASSING_RADIUS_METERS }),
  ...(heading !== undefined && { heading, heading_tolerance: HEADING_TOLERANCE_DEGREES }),
});

/** @param {import('./planRoute').RouteRequest} request */
const costingOf = ({ motorways, avoidTolls, avoidFerries }) => ({
  use_highways: motorways ? 1 : 0,
  ...(avoidTolls && { use_tolls: 0 }),
  ...(avoidFerries && { use_ferry: 0 }),
});

/** @param {import('./planRoute').RouteRequest} request */
function requestBody(request) {
  const { stops, alternatives, avoid = [], heights = false, departAt } = request;
  return {
    locations: stops.map(toLocation),
    costing: 'motorcycle',
    costing_options: { motorcycle: costingOf(request) },
    directions_type: 'maneuvers',
    // Valhalla offers alternatives between two locations only.
    ...(alternatives && stops.length === 2 && { alternates: ALTERNATIVES }),
    ...(avoid.length > 0 && { exclude_locations: avoid.map(toLocation) }),
    ...(heights && { elevation_interval: HEIGHT_INTERVAL_METERS }),
    ...(departAt && { date_time: { type: DEPART_AT, value: departAt } }),
  };
}

const isKnownHeight = ({ elevation }) =>
  elevation > NO_HEIGHT_METERS && elevation <= MAX_HEIGHT_METERS;

/**
 * @param {number[]} elevations at every interval of a leg, and the last one at its end
 * @param {number} lengthKm
 */
const heightsAlong = (elevations, lengthKm) =>
  elevations
    .map((elevation, index) => ({
      km: Math.min((index * HEIGHT_INTERVAL_METERS) / 1000, lengthKm),
      elevation,
    }))
    .filter(isKnownHeight);

/** @returns {import('./motorwayAllowance').Leg} */
function toLeg({ shape, maneuvers, elevation }) {
  const points = decodePolyline(shape);
  const lengthKm = maneuvers.reduce((sum, { length }) => sum + length, 0);
  // Absent unless asked for, which then counts as one unknown height.
  let heights = heightsAlong([elevation].flat(), lengthKm);
  let startKm = 0;
  return {
    stretches: maneuvers.map((maneuver) => {
      const endKm = startKm + maneuver.length;
      const own = heights.filter(({ km }) => km <= endKm);
      const stretch = {
        motorway: maneuver.highway === true,
        toll: maneuver.toll === true,
        ferry: maneuver.ferry === true,
        timeRestricted: maneuver.has_time_restrictions === true,
        km: maneuver.length,
        seconds: maneuver.time,
        points: points.slice(maneuver.begin_shape_index, maneuver.end_shape_index + 1),
        heights: own.map((height) => ({ ...height, km: height.km - startKm })),
      };
      heights = heights.slice(own.length);
      startKm = endKm;
      return stretch;
    }),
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

const rounded = (degrees) => Number(degrees.toFixed(REACH_DECIMALS));

/** @param {{ at: { lat: number, lon: number }, minutes: number }} wish */
const reachBody = ({ at, minutes }) => ({
  locations: [{ lat: rounded(at.lat), lon: rounded(at.lon) }],
  costing: 'motorcycle',
  costing_options: { motorcycle: { use_highways: 0, use_trails: 0 } },
  contours: [{ time: minutes }],
  polygons: true,
  denoise: 1,
  generalize: REACH_GENERALIZE_METERS,
});

// GeoJSON: longitude before latitude, the outer ring of a polygon first.
const ringSchema = z.array(z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]));
const reachSchema = z.object({
  features: z.tuple([
    z.object({
      geometry: z.discriminatedUnion('type', [
        z.object({ type: z.literal('Polygon'), coordinates: z.array(ringSchema).min(1) }),
        z.object({
          type: z.literal('MultiPolygon'),
          coordinates: z.array(z.array(ringSchema).min(1)).min(1),
        }),
      ]),
    }),
  ]),
});

/** @param {unknown} body @returns {Point[]} the largest area's edge, islands and holes left out */
function toRing(body) {
  const answer = reachSchema.safeParse(body);
  if (!answer.success) throw new RoutingUnavailableError('the routing server gave no area');
  const [{ geometry }] = answer.data.features;
  const areas = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const [[edge]] = areas.toSorted(([one], [other]) => other.length - one.length);
  return edge.map(([lon, lat]) => [lat, lon]);
}

const readJson = (/** @type {Response} */ response) => response.json();

/** @param {() => Promise<Response>} send @param {(response: Response) => Promise<any>} [read] */
async function readAnswer(send, read = readJson) {
  try {
    const response = await send();
    return { status: response.status, body: await read(response) };
  } catch (failure) {
    throw new RoutingUnavailableError('the routing server did not answer', { cause: failure });
  }
}

/**
 * @param {{ url: string, clientId?: string, fetchRoute?: typeof fetch, now?: () => number,
 *   wait?: (milliseconds: number) => Promise<unknown> }} options `clientId` names the app to the
 *   public server, which asks published apps for it
 * @returns {{ findRoutes: import('./planRoute').FindRoutes, findReach: FindReach }}
 */
function createValhallaClient({
  url,
  clientId,
  fetchRoute = fetch,
  now = Date.now,
  wait = setTimeout,
}) {
  const takeTurn = createPacer({ now, wait });

  /** @param {string} path @param {object} body @param {(response: Response) => Promise<any>} [read] */
  async function ask(path, body, read) {
    await takeTurn();
    const answer = await readAnswer(
      () =>
        fetchRoute(`${url}${path}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // The operator's terms refuse a library's default User-Agent.
            ...(clientId && { 'X-Client-Id': clientId, 'User-Agent': clientId }),
          },
          body: JSON.stringify(body),
          // Riders' stops go to the configured host and no other.
          redirect: 'error',
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        }),
      read,
    );
    if (answer.status === 200) return answer.body;
    const code = answer.body?.error_code;
    const failure = `the routing server answered ${answer.status}, error ${code}`;
    if (NO_ROUTE_ERROR_CODES.has(code)) throw new NoRouteError(failure);
    throw new RoutingUnavailableError(failure);
  }

  /** @type {import('./planRoute').FindRoutes} */
  const findRoutes = async (request) => toRoutes(await ask('/route', requestBody(request)));

  /** @type {FindReach} */
  const findReach = async (wish) =>
    toRing(
      await ask('/isochrone', reachBody(wish), (response) =>
        readCappedJson(response, { maxBytes: MAX_REACH_BYTES }),
      ),
    );

  return { findRoutes, findReach };
}

module.exports = { NoRouteError, RoutingUnavailableError, createValhallaClient };
