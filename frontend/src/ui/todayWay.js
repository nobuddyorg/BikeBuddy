// The way to the next place where the plan has none, as after "Straight to the hotel": asked of the API
// like a route of the planner, kept for the session, and never saved in the trip.
import { askInTurn } from '../lib/askInTurn.js';
import { avoidedOn, inheritedSettings } from '../lib/tripDays.js';
import { pause } from './dialogTalk.js';
import { announce, WEATHER_CHANGED } from './events.js';
import { offline } from './offlineState.js';
import { requestRoute } from './mapServices.js';

/** @typedef {import('../lib/tripDays.js').Position} Position */

// The routing server gives a rider one route every 30 seconds once the allowance is used up.
const REST_MS = 30_000;
/** A day that is only to get somewhere takes any motorway (functions/src/lib/validation.js). */
const ANY_MOTORWAY_KM = 100;

/** @type {Map<string, { distanceKm: number, durationSeconds: number }>} */
const ways = new Map();
let isAsking = false;
let wantedKey = '';
let failedKey = '';

/** @param {{ from: Position, to: Position }} ends */
const keyOf = ({ from, to }) => [from.lat, from.lon, to.lat, to.lon].join(' ');

/** What was found of a way, nothing before. @type {import('../lib/todayView.js').WayBetween} */
export const wayBetween = (ends) => ways.get(keyOf(ends));

/** @param {import('../lib/tripDays.js').Trip} trip @param {string} dayId */
function motorwayKmOf(trip, dayId) {
  const day = trip.days.find(({ id }) => id === dayId);
  const { transfer, motorwayKm = 0 } = { ...inheritedSettings(trip, dayId), ...day };
  return transfer ? ANY_MOTORWAY_KM : motorwayKm;
}

/** Whether the way is worth a request: not while the route of the day is still to come. */
const isMissing = ({ from, next, dayId }, { routes }) =>
  Boolean(from && next?.isEstimate && next.km > 0) &&
  (!routes.has(dayId) || routes.get(dayId).route !== undefined);

/**
 * Asks once for the way to the next place if it is only estimated; until then, and without a network, the
 * estimate stays. News is announced as WEATHER_CHANGED. Called on each drawing of Today.
 *
 * @param {import('../lib/todayView.js').Today} today @param {import('./tripKnown.js').Known} known
 */
export async function askForWay(today, known) {
  if (offline.since() || !isMissing(today, known)) {
    stopAskingForWay();
    return;
  }
  const { from, next, dayId } = today;
  const ends = { from, to: { lat: next.lat, lon: next.lon } };
  const key = keyOf(ends);
  if (key !== wantedKey) failedKey = '';
  wantedKey = key;
  if (isAsking || key === failedKey) return;
  isAsking = true;
  await askInTurn([key], {
    ask: () =>
      requestRoute({
        stops: [ends.from, ends.to],
        motorwayKm: motorwayKmOf(known.trip, dayId),
        curvy: false,
        roundTrip: false,
        ...avoidedOn(known.trip, dayId),
      }),
    learn: (_, answer) => ways.set(key, answer),
    pause,
    restMs: REST_MS,
    isWanted: () => wantedKey === key,
  });
  isAsking = false;
  if (!ways.has(key) && wantedKey === key) failedKey = key;
  announce(WEATHER_CHANGED);
}

/** Today is left, or the way is known. */
export function stopAskingForWay() {
  wantedKey = '';
}
