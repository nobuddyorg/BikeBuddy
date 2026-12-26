// Stores a new trip, wherever it comes from, with the lines of its days, and shows it.
import { askInTurn } from '../lib/askInTurn.js';
import { summaryOfTrip } from '../lib/offlineTrip.js';
import { tripEnds } from '../lib/tripDrafts.js';
import { tripBody } from '../lib/tripOperations.js';
import * as i18n from './i18n.js';
import { state } from './state.js';
import { addCollection } from './collectionCreation.js';
import { deleteCollection } from './collectionRequests.js';
import { showSummary } from './collectionSummaries.js';
import { pause } from './dialogTalk.js';
import { announce, TRIP_WANTED } from './events.js';
import { requestDayRoute } from './tripRequests.js';
import { tripWords } from './tripSentences.js';

const t = i18n.t;

// The API takes a save every twelve seconds once an account has used up its first hundreds.
const SAVE_REST_MS = 12_000;

const NO_ATTEMPT = { key: '', made: undefined };
// As first sent: sent again as it was, it is stored once, also where an answer got lost.
let attempt = NO_ATTEMPT;

export const newId = () => crypto.randomUUID();

/** What a trip without a name is called, after its places as far as they have names. */
export function suggestedName(read) {
  const ends = tripEnds(read);
  return ends ? t('planner.suggestedName', ends) : t('trip.new');
}

/** A trip that lacks some of its lines helps nobody, so then there is none. */
async function storeLines(tripId, lines) {
  const { problem } = await askInTurn(lines, {
    ask: (line) => requestDayRoute(tripId, line),
    learn: () => {},
    pause,
    restMs: SAVE_REST_MS,
  });
  if (problem) await deleteCollection(tripId);
  return problem;
}

/**
 * Stores a trip that was made of something else.
 *
 * @param {{ key: string, make: () => { trip: object, lines?: object[] } | { refused: string } }} wish
 *   `key` says what it is made of: only for another one a trip with ids of its own is made. `lines`
 *   go to the API one by one; the `{ dayId }` of a copy lets it take over a line it has already
 * @returns {Promise<{ id?: string, problem?: string }>} its id for `showTrip`, or why there is none
 */
export async function makeTrip({ key, make }) {
  if (attempt.key !== key) attempt = { key, made: make() };
  const { trip, lines = [], refused } = attempt.made;
  if (refused) {
    attempt = NO_ATTEMPT;
    return { problem: tripWords().refusal(refused) };
  }
  const { answer, status, problem } = await addCollection({ id: trip.id, ...tripBody(trip) });
  if (!answer) {
    // Refused, it is not stored; without an answer it may be.
    if (status < 500) attempt = NO_ATTEMPT;
    return { problem };
  }
  const lineProblem = await storeLines(trip.id, lines);
  attempt = NO_ATTEMPT;
  if (lineProblem) return { problem: lineProblem };
  if (!state.user) return {};
  // Its days have no lengths before it is open.
  const collection = { ...trip, kind: 'trip', updatedAt: answer.updatedAt };
  showSummary(summaryOfTrip({ collection, dayRoutes: [], routes: [] }));
  return { id: trip.id };
}

/** Opens its panel, once the dialog it was made in is closed. @param {string} tripId */
export function showTrip(tripId) {
  state.openCollectionId = tripId;
  announce(TRIP_WANTED);
}
