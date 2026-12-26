// Roads that are closed at the time of a day: asked of the API once for each route, date and hour, when
// the day is opened. News is announced as WEATHER_CHANGED. It is never said that a road is open.
import { askInTurn } from '../lib/askInTurn.js';
import { closureHint, closureKey, goingRound } from '../lib/closedRoads.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { announce, WEATHER_CHANGED } from './events.js';
import { closureAnswers } from './closureAnswers.js';
import { offline } from './offlineState.js';
import { localToday } from './localToday.js';
import { createGroup, createParagraph, createTextAction, createWarning } from './tripElements.js';
import { readTrip } from './tripKnown.js';
import { applyWithUndo } from './tripNotice.js';
import { requestClosures } from './tripRequests.js';
import { routeStatus } from './tripRoutes.js';
import { selectedInTrip } from './tripSelection.js';
import { weatherWords } from './tripSentences.js';
import { saving, trip } from './tripStore.js';

const t = i18n.t;

/** @typedef {import('./tripKnown.js').Known} Known */
/** @typedef {import('../lib/closedRoads.js').Closure} Closure */

const NOT_ANSWERED = Object.freeze({ closed: false, unchecked: true });
// It shares its allowance with the routes, which gives one every 30 seconds once it is used up.
const REST_MS = 30_000;

let isAsking = false;
/** The question that was given up; asked again once the day is opened again. */
let failedKey = '';

const keyOf = (known, dayId) => closureKey(known, { dayId, today: localToday() });

/** What is known of a day; `undefined` while it is not, or where there is nothing to ask. */
const closureOf = (known, dayId) => {
  const key = keyOf(known, dayId);
  return key && key === failedKey ? NOT_ANSWERED : closureAnswers.get(key);
};

const selectedKey = () => (trip() ? keyOf(readTrip(), selectedInTrip().dayId) : '');

/** One request at a time for each rider: a route that is missing goes first. @param {Known} known */
const areRoutesDone = ({ routes }) =>
  [...routes.keys()].every((dayId) => ['', 'failed'].includes(routeStatus(dayId).state));

async function ask({ key, dayId }) {
  const tripId = state.openCollectionId;
  isAsking = true;
  await askInTurn([key], {
    ask: () => requestClosures(tripId, { dayId }),
    learn: (_, answer) => closureAnswers.set(key, answer),
    pause: (delayMs) => new Promise((resolve) => setTimeout(resolve, delayMs)),
    restMs: REST_MS,
    // The day was changed or closed meanwhile, or the trip.
    isWanted: () => selectedKey() === key,
  });
  isAsking = false;
  // Lost with the network, it is asked again once that is back.
  if (!trip() || offline.since()) return;
  if (!closureAnswers.has(key) && selectedKey() === key) failedKey = key;
  announce(WEATHER_CHANGED);
  askForClosures(readTrip());
}

/** Asks for the selected day, if it has a date and a road that is not always open. @param {Known} known */
export function askForClosures(known) {
  if (offline.since()) return;
  const { dayId } = selectedInTrip();
  const key = keyOf(known, dayId);
  if (key !== failedKey) failedKey = '';
  if (key === '' || key === failedKey || closureAnswers.has(key)) return;
  // The API knows only what is saved.
  if (isAsking || saving().state !== 'saved' || !areRoutesDone(known)) return;
  ask({ key, dayId });
}

function createWayRound(dayId) {
  const label = t('trip.hintDo.goRound');
  return createTextAction({ action: 'go-round', ids: { dayId }, label });
}

function createClosure({ dayId, closure }) {
  const { closed, detourKm } = closure;
  const parts = closed
    ? [createWarning(weatherWords().closure({ detourKm }))]
    : [createParagraph({ className: 'trip-day-notes', text: t('closure.unchecked') })];
  if (detourKm !== undefined) parts.push(createWayRound(dayId));
  const note = createGroup({ className: 'trip-closed-road' }, parts);
  note.dataset.testid = 'trip-closure';
  return note;
}

/** For the opened day. @type {typeof import('./tripDayWeather.js').weatherNotes} */
export function closureNotes({ day }, known) {
  const closure = closureOf(known, day.id);
  if (!closure?.closed && !closure?.unchecked) return [];
  const drawn = { dayId: day.id, closure };
  return [{ key: 'closure', look: drawn, create: () => createClosure(drawn) }];
}

/** Of the kinds closedRoad and noWayRound. @param {Known} known @returns {import('../lib/tripHints.js').Hint[]} */
export const closureHints = (known) =>
  known.trip.days.flatMap(({ id: dayId }) => {
    const closure = closureOf(known, dayId);
    return closure ? closureHint(known.trip, { dayId, closure }) : [];
  });

/** What the button "Go round it" does. @param {HTMLElement} button with `data-day-id` */
export function goRound({ dataset: { dayId } }) {
  const closure = closureOf(readTrip(), dayId);
  if (!closure?.closed) return;
  applyWithUndo(goingRound(trip(), { dayId, at: closure.at }), { label: t('trip.did.closures') });
}

/** For the panel that closes: opened again, a day that was given up is asked for again. */
export function leaveClosures() {
  failedKey = '';
}
