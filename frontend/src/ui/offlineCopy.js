// The copy of the open trip on this device, for a rider without a network: made and refreshed while there
// is one, and what the panel says of it.
import { answerOf, isKeptOffline } from '../lib/offlineTrip.js';
import { closureKey } from '../lib/closedRoads.js';
import { closureAnswers } from './closureAnswers.js';
import { setVisible } from './dom.js';
import { announce, TRIP_CHANGED } from './events.js';
import * as i18n from './i18n.js';
import { localDate, localToday, minuteOfDay } from './localToday.js';
// With the trip, as it cannot be fetched once the network has gone.
import './needsNetwork.js';
import { offline } from './offlineState.js';
import { offlineStore } from './offlineStore.js';
import { state } from './state.js';
import { askForPoints, writeCopy } from './tripCopies.js';
import { tripOffline } from './tripDom.js';
import { readTrip } from './tripKnown.js';
import { routeStatus } from './tripRoutes.js';
import { roadWords } from './tripSentences.js';
import { asOf, learnRoute, storedTrip, trip } from './tripStore.js';
import { forecastToKeep } from './weatherData.js';

const t = i18n.t;

const NOTHING_WRITTEN = { tripId: '', key: '', answer: undefined, copiedAt: undefined };
/** The copy that was written last. */
let written = NOTHING_WRITTEN;
let isFailed = false;
let isWriting = false;
/** Whether the page itself is on this device as well (sw.js): without it no copy is ever shown. */
let isPageKept = false;

const copyTime = () => (written.tripId === state.openCollectionId ? written.copiedAt : undefined);

function lineText() {
  const time = offline.since() ? asOf() : copyTime();
  if (isFailed && !offline.since()) return t('offline.notKept');
  if (!time || !(isPageKept || offline.since())) return '';
  const known = {
    copied: { date: localDate(time), minute: minuteOfDay(time) },
    today: localToday(),
  };
  if (!offline.since()) return roadWords().ready(known);
  const parts = [roadWords().offline(known), offline.needsSignIn() && t('offline.signIn')];
  return parts.filter(Boolean).join(' ');
}

/** The line above the days. */
function render(isNeeded) {
  const text = isNeeded || offline.since() ? lineText() : '';
  // That it was copied again is no news to a screen reader, that the network is gone is.
  tripOffline.setAttribute('aria-live', offline.since() ? 'polite' : 'off');
  if (tripOffline.textContent !== text) tripOffline.textContent = text;
  tripOffline.classList.toggle('is-offline', offline.since() !== undefined);
  setVisible(tripOffline, text !== '');
}

/** @typedef {import('./tripKnown.js').Known} Known */

const closuresOf = (known) =>
  known.trip.days.flatMap(({ id: dayId }) => {
    const key = closureKey(known, { dayId, today: localToday() });
    const closure = closureAnswers.get(key);
    return closure ? [[key, closure]] : [];
  });

/** Changes with anything that is worth writing the copy for. */
const keyOf = ({ answer, copiedAt, forecast, closures }) =>
  JSON.stringify([
    answer.collection.revision,
    copiedAt,
    answer.routes.map(({ routeId, points }) => [routeId, Boolean(points)]),
    [forecast?.askedAtMs, forecast?.keys],
    closures.map(([key]) => key),
  ]);

const areRoutesDone = (known) =>
  [...known.routes.keys()].every((dayId) => ['', 'failed'].includes(routeStatus(dayId).state));

/** What the points were asked for last, as an answer that does not come is not asked for again. */
let pointsAskedFor = '';

async function completePoints(tripId, answer) {
  if (pointsAskedFor === written.key) return;
  pointsAskedFor = written.key;
  // Drawing the trip with each of them writes the copy again.
  await askForPoints(answer, {
    isWanted: () => state.openCollectionId === tripId,
    learn: (route) => learnRoute(tripId, route),
  });
}

async function write(copy) {
  const { id: tripId } = copy.answer.collection;
  isWriting = true;
  try {
    const answer = await writeCopy(copy);
    [isFailed, written] = [false, { tripId, answer, key: keyOf(copy), copiedAt: copy.copiedAt }];
  } catch (error) {
    console.warn(error); // no space, or storage is blocked
    [isFailed, written] = [true, { ...NOTHING_WRITTEN, tripId, key: keyOf(copy) }];
  }
  isWriting = false;
}

async function forget(tripId) {
  if (written.tripId !== tripId) return;
  written = NOTHING_WRITTEN;
  await offlineStore.trips.remove(tripId);
}

/**
 * Called on each drawing of the open trip; it writes only what is new.
 *
 * @param {Known} known
 */
export async function keepCopy(known) {
  const tripId = state.openCollectionId;
  const isNeeded = isKeptOffline({ trip: known.trip, today: localToday() });
  render(isNeeded);
  if (offline.since() || isWriting) return;
  if (!isNeeded) {
    await forget(tripId);
    return;
  }
  const stored = storedTrip();
  if (!stored) return;
  const copy = {
    ...{ answer: answerOf(stored, known.routes), copiedAt: asOf() },
    ...{ forecast: forecastToKeep(), closures: closuresOf(known) },
  };
  if (written.tripId === tripId && written.key === keyOf(copy)) {
    if (written.answer && areRoutesDone(known)) await completePoints(tripId, written.answer);
    return;
  }
  await write(copy);
  // What has changed meanwhile was not written.
  if (state.openCollectionId === tripId && trip()) await keepCopy(readTrip());
}

// Not where the browser blocks it, as in some private windows.
navigator.serviceWorker?.ready.then(() => {
  isPageKept = true;
  if (trip()) announce(TRIP_CHANGED);
});
