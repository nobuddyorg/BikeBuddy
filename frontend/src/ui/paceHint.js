// "You usually need 8 % longer than planned": offered beside the breaks of a day, never applied by itself.
// Worked out from the last ridden days of the rider's trips, which are asked for when the roads of a day are
// unfolded, and once.
import { runWithConcurrency } from '../lib/concurrency.js';
import { lookBackWords } from '../lib/lookBackWords.js';
import { daysAsPlanned, ENOUGH_DAYS, offerOfPace, riderPace } from '../lib/riderPace.js';
import { activeDays } from '../lib/tripDays.js';
import { createDayRoutes } from '../lib/tripRoutes.js';
import { fetchCollection } from './collectionRequests.js';
import { createTextSpan } from './dom.js';
import { announce, TRIP_CHANGED } from './events.js';
import * as i18n from './i18n.js';
import { readRides } from './lookBackData.js';
import { offline } from './offlineState.js';
import { state } from './state.js';
import { createTextAction } from './tripElements.js';

/** @typedef {Pick<import('./tripKnown.js').Known, 'trip' | 'routes'>} Ridden a trip and its routes */
/** @typedef {NonNullable<ReturnType<typeof offerOfPace>>} Offer */

const t = i18n.t;

// "Usually" is lately, and each trip and each ride is a request.
const LAST_TRIPS = 3;
const LAST_DAYS = 12;
const AT_ONCE = 4;

/** What was asked for last, and the trips that came. @type {{ key: string, trips: Ridden[] }} */
let asked = { key: '', trips: [] };

/** The last trips with a ride beside the open one. */
const lastTrips = () =>
  state.trips
    .filter(({ id, tourIds }) => id !== state.openCollectionId && tourIds.length > 0)
    .toSorted((one, other) => (other.startDate ?? '').localeCompare(one.startDate ?? ''))
    .slice(0, LAST_TRIPS);

async function readTrip({ id }) {
  const { answer } = await fetchCollection(id);
  if (!answer) return [];
  const routes = createDayRoutes();
  routes.learnTrip(answer.collection, answer);
  return [{ trip: answer.collection, routes: routes.routesOf(answer.collection) }];
}

/** Of the open trip first, then of the last ones, the latest day first. @param {Ridden[]} trips */
const lastRideIds = (trips) =>
  trips
    .flatMap(({ trip }) => activeDays(trip).toReversed())
    .filter(({ tourIds = [] }) => tourIds.length > 0)
    .slice(0, LAST_DAYS)
    .flatMap(({ tourIds }) => tourIds);

const rideCount = (rides) => rides.reduce((sum, { tourIds = [] }) => sum + tourIds.length, 0);

/** Asks for what is needed to say how long this rider needs. @param {Ridden} open the open trip */
export async function askForPace(open) {
  const last = lastTrips();
  if (rideCount([...last, ...activeDays(open.trip)]) < ENOUGH_DAYS) return;
  const key = JSON.stringify([state.openCollectionId, last.map(({ id }) => id)]);
  if (offline.since() || key === asked.key) return;
  asked = { key, trips: [] };
  const outcomes = await runWithConcurrency({ items: last, limit: AT_ONCE, worker: readTrip });
  const trips = outcomes.flatMap(({ value = [] }) => value);
  await readRides(lastRideIds([open, ...trips]));
  if (asked.key !== key) return;
  asked = { key, trips };
  announce(TRIP_CHANGED);
}

/**
 * What to offer for a day with these pauses, once it is known.
 *
 * @param {Ridden} open @param {number} breakMinutes @returns {Offer | undefined}
 */
export function paceOffer(open, breakMinutes) {
  const days = [open, ...asked.trips].flatMap((ridden) =>
    daysAsPlanned({ ...ridden, tours: state.tours }),
  );
  return offerOfPace(riderPace(days), breakMinutes);
}

/** @param {string} dayId @param {Offer} [offer] @returns {HTMLElement[]} none while there is nothing to say */
export function createPaceHints(dayId, offer) {
  if (!offer) return [];
  const { breakMinutes: minutes } = offer;
  const { pace } = lookBackWords({ t, locale: i18n.intlLocale() });
  const button = createTextAction({
    action: 'plan-breaks',
    ids: { dayId },
    label: t('pace.apply', { minutes }),
  });
  button.dataset.minutes = String(minutes);
  const hint = document.createElement('div');
  hint.className = 'trip-pace';
  hint.dataset.testid = 'trip-pace';
  hint.append(createTextSpan('', pace(offer)), button);
  return [hint];
}
