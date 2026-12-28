// The map services behind the API: places and routes. Everything that asks one of them does it here, so
// that each of them has one request of this page at a time, and places a typed search beside it.
import { hotelsNearby } from '../lib/nearbyPlaces.js';
import { createLane } from '../lib/requestLane.js';
import { send } from './collectionRequests.js';
import * as i18n from './i18n.js';

// A round trip asks the routing server about six times, each answered within ten seconds or not at all.
const ROUTE_LIMIT_MS = 60_000;

/** @typedef {import('../lib/askInTurn.js').Outcome} Outcome */
/** @typedef {import('../lib/tripDays.js').Position} Position */
/** @typedef {{ isWanted?: () => boolean }} Waiting whether somebody still waits for it when its turn comes */

/** @type {Outcome} */
const NOT_ASKED = { problem: '' };

const placesLane = createLane();
const routesLane = createLane();

/** @param {object} body @returns {Promise<Outcome>} */
const sendLookup = (body) => send('/api/v1/places/lookup', { method: 'POST', body });

/** @param {object} body @param {Waiting} [waiting] @returns {Promise<Outcome>} */
const askForPlaces = async (body, waiting) =>
  (await placesLane(() => sendLookup(body), waiting)) ?? NOT_ASKED;

/** Ends in any case. @param {string} path @param {object} body @returns {Promise<Outcome>} */
export async function askInTime(path, body) {
  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), ROUTE_LIMIT_MS);
  const outcome = await send(path, { method: 'POST', body, signal: limit.signal });
  clearTimeout(timer);
  return outcome;
}

/**
 * Asks the routing server through the API, and ends in any case.
 *
 * @param {string} path @param {object} body @param {Waiting} [waiting] @returns {Promise<Outcome>}
 */
export const askForRoute = async (path, body, waiting) =>
  (await routesLane(() => askInTime(path, body), waiting)) ?? NOT_ASKED;

/**
 * A search goes at once: a rider who types a new one waits for no older one, and the API takes two
 * lookups at a time.
 *
 * @param {{ text: string, near?: object } | { at: object, stays?: true }} lookup a search, or a position
 *   to name or to find hotels near
 */
export const lookUpPlaces = (lookup) => {
  const ask = 'text' in lookup ? sendLookup : askForPlaces;
  return ask({ ...lookup, language: i18n.getLocale() });
};

/**
 * One kind of place around a position, near enough to ride to.
 *
 * @param {{ kind: import('../lib/nearbyPlaces.js').NearbyKind, at: Position }} lookup
 * @param {Waiting} [waiting]
 * @returns {Promise<Outcome>} `answer`: `{ places, isCut }`, in any order; `isCut` where there are more
 */
export async function lookUpNearby({ kind, at: { lat, lon } }, waiting) {
  const at = { lat, lon };
  if (kind !== 'hotel') return askForPlaces({ kind, at }, waiting);
  const lookup = { stays: true, at, language: i18n.getLocale() };
  const { answer, ...failure } = await askForPlaces(lookup, waiting);
  return answer ? { answer: hotelsNearby(answer) } : failure;
}

/**
 * The town nearest to a position.
 *
 * @param {Position} at @param {Waiting} [waiting]
 * @returns {Promise<Outcome>} `answer`: `{ places }`, one, or none within 10 km
 */
export const lookUpTown = ({ lat, lon }, waiting) =>
  askForPlaces({ town: true, at: { lat, lon }, language: i18n.getLocale() }, waiting);

/**
 * How far one gets from a position.
 *
 * @param {{ at: Position, minutes: number }} wish 10 to 120 minutes @param {Waiting} [waiting]
 * @returns {Promise<Outcome>} `answer`: `{ ring }`, a closed line of `[lat, lon]`
 */
export const requestReach = ({ at: { lat, lon }, minutes }, waiting) =>
  askForRoute('/api/v1/routes/reach', { at: { lat, lon }, minutes }, waiting);

/**
 * A route through some stops. One with `through` is only passed, which needs `motorwayKm: 0`, no curves
 * and no round trip.
 *
 * @param {{ stops: (Position & { through?: true })[], motorwayKm: number, curvy: boolean,
 *   roundTrip: boolean, avoidTolls?: boolean, avoidFerries?: boolean }} wish
 * @param {Waiting} [waiting]
 * @returns {Promise<Outcome>} `answer`: `{ points, distanceKm, durationSeconds, motorwayKm,
 *   withinMotorwayLimit, hasToll, hasFerry, pace }`, where `pace` says after how many kilometres how many seconds
 *   have gone, in steps from the start to the end
 */
export const requestRoute = (wish, waiting) => askForRoute('/api/v1/routes/plan', wish, waiting);
