// The trips this page has read, saved by themselves while they are changed, and what the screens of the
// open one read and change. Whatever is asked here is about the trip in `state.openCollectionId`.
import { remember, undoStep } from '../lib/tripHistory.js';
import { applyOperations, proposed, tripBody } from '../lib/tripOperations.js';
import { ownCoverPicture } from '../lib/collectionView.js';
import { answerOf, summaryOfTrip } from '../lib/offlineTrip.js';
import { createDayRoutes } from '../lib/tripRoutes.js';
import { closureAnswers } from './closureAnswers.js';
import { state } from './state.js';
import { announce, TRIP_CHANGED } from './events.js';
import { keptTrips } from './collectionKept.js';
import { removeSummary, showSummary, summaryOf } from './collectionSummaries.js';
import { createHolder, isBeingDeleted } from './heldDocuments.js';
import { offlineStore } from './offlineStore.js';
import { riderId } from './rider.js';
import { dropCopy } from './tripCopies.js';
import { dropPhotosOfTrip } from './waitingKept.js';
import { learnForecast } from './weatherData.js';

/** @typedef {import('../lib/tripOperations.js').Operation} Operation */
/** @typedef {import('../lib/tripOperations.js').Refusal} Refusal */

const isOpen = (tripId) => tripId === state.openCollectionId;

function showInList({ id, queue, updatedAt, routes: dayRoutes, coverUrl: photoUrl, ownCover }) {
  if (isBeingDeleted(id)) return;
  const document = { ...queue.status().document, id, updatedAt };
  const covers = { ownCoverUrl: ownCover?.thumbUrl, photoUrl, listed: summaryOf(id) };
  showSummary(summaryOfTrip(answerOf(document, dayRoutes.routesOf(document)), covers));
}

/** What this device has of a trip, together with its weather and closed roads. */
async function copyOf(tripId) {
  try {
    const copies = await offlineStore.trips.of(riderId());
    const copy = copies.find(({ id }) => id === tripId);
    if (copy?.forecast) learnForecast(copy.forecast);
    copy?.closures.forEach(([key, closure]) => closureAnswers.set(key, closure));
    return copy;
  } catch (error) {
    console.warn(error); // blocked: nothing was kept
    return undefined;
  }
}

const holder = createHolder({
  kept: keptTrips,
  copyOf,
  bodyOf: tripBody,
  applyOperations,
  partsOf: ({ collection, ownCover }) => ({ ownCover: ownCoverPicture(collection.id, ownCover) }),
  learn(entry, { document, answer }) {
    entry.history ??= [];
    entry.routes ??= createDayRoutes();
    entry.routes.learnTrip(document, answer);
  },
  publish(entry) {
    showInList(entry);
    if (isOpen(entry.id)) announce(TRIP_CHANGED);
  },
  dropped(tripId) {
    removeSummary(tripId);
    Promise.all([dropCopy(tripId), dropPhotosOfTrip(tripId)]).catch((error) => console.warn(error));
    if (isOpen(tripId)) announce(TRIP_CHANGED);
  },
  // Read again as it was left, it keeps its Undo and the routes with their points.
  isCurrent: ({ updatedAt }, { collection }) => updatedAt === collection.updatedAt,
});

/** Reads a trip in full, for its panel. @returns {Promise<import('../lib/saveQueue.js').Outcome>} never a rejection */
export const holdTrip = holder.hold;

/** Takes a trip that is gone off every screen, with what was not saved of it. */
export const dropTrip = holder.drop;

/** None while a collection is open, which is held in the same place. */
function openEntry() {
  const entry = holder.held(state.openCollectionId);
  return entry?.queue.status().document.kind === 'trip' ? entry : undefined;
}

/** The open trip with every change, saved or not; undefined until it is read, or once it is gone. */
export const trip = () => openEntry()?.queue.status().document;

/** By day, `{ routeId, route? }` for each day that has a route (lib/tripRoutes.js). */
export function routes() {
  const entry = openEntry();
  return entry ? entry.routes.routesOf(trip()) : new Map();
}

/** When the API last told how the open trip is. */
export const asOf = () => openEntry().asOf;

/** The open trip as it is stored, for the copy on this device; undefined while a change waits for its save. */
export function storedTrip() {
  const { id, queue, updatedAt } = openEntry();
  const { state: saved, document, revision } = queue.status();
  return saved === 'saved' ? { ...document, id, revision, updatedAt } : undefined;
}

/** A route that was asked for, whichever trip is open by now. @param {string} tripId @param {import('../lib/tripRoutes.js').Route} route */
export function learnRoute(tripId, route) {
  holder.held(tripId)?.routes.learnRoute(route);
  if (isOpen(tripId)) announce(TRIP_CHANGED);
}

/** @returns {{ state: import('../lib/saveQueue.js').State, problem: string, unsaved: number, mergeKey: string }} what saving has to say */
export function saving() {
  const { queue, mergeKey } = openEntry();
  return { ...queue.status(), mergeKey };
}

/** Saves what waits, as when the panel closes. @param {string} tripId */
export const saveNow = (tripId) => holder.held(tripId)?.queue.flush();

/**
 * The one way to change the open trip: saved by itself, taken back by `undo`.
 *
 * @param {Operation | Refusal} operation as the functions of lib/tripChanges.js and its like answer
 *   it, a refusal too
 * @param {{ label: string, group?: string }} step `label` says what was done, for Undo; quick changes
 *   of one `group`, such as the taps on a stepper, are taken back together
 * @returns {{ refused: string }} '' if it was done, else why not (`refusalText`, lib/tripWords.js)
 */
export function change(operation, { label, group = '' }) {
  if ('refused' in operation) return { refused: operation.refused };
  const entry = openEntry();
  if (!entry) return { refused: 'gone' };
  const before = trip();
  const possible = proposed(before, operation);
  if ('refused' in possible) return { refused: possible.refused };
  const historyBefore = entry.history;
  // First, so that the button is there when the screens hear of the change.
  entry.history = remember(historyBefore, { before, label, group, atMs: Date.now() });
  if (holder.change(entry.id, operation)) return { refused: '' };
  entry.history = historyBefore;
  return { refused: 'gone' };
}

/**
 * For what the app itself adds to the open trip, such as the name of a place that was tapped: saved, but no
 * step of its own for Undo.
 *
 * @param {Operation | Refusal} operation
 */
export function changeQuietly(operation) {
  const entry = openEntry();
  if (entry && !('refused' in operation)) holder.change(entry.id, operation);
}

/** For where a trip is listed, which is no step for Undo either, and goes on once it is closed. @returns {boolean} */
export const changeTrip = holder.change;

/** @param {string} tripId @param {{ tourId: string, imageId: string, thumbUrl: string }} photo @returns {boolean} */
export function chooseTripCover(tripId, { tourId, imageId, thumbUrl }) {
  const entry = holder.held(tripId);
  if (!entry) return false;
  entry.coverUrl = thumbUrl;
  return holder.change(tripId, { kind: 'chooseCover', tourId, imageId });
}

/** The rider's own picture as the cover of the open trip. */
export const ownCover = () => openEntry()?.ownCover;

/** Once it was uploaded, or taken away. @param {string} tripId @param {{ id: string, url: string, thumbUrl: string }} [answered] */
export function learnOwnCover(tripId, answered) {
  const entry = holder.held(tripId);
  if (!entry) return;
  entry.ownCover = ownCoverPicture(tripId, answered);
  // What there is without it, only the list of the API tells.
  if (answered) showInList(entry);
  if (isOpen(tripId)) announce(TRIP_CHANGED);
}

const lastStep = () => undoStep(openEntry()?.history ?? [], { document: trip() });

/** What Undo would take back, by its label; '' for nothing. */
export const undoLabel = () => lastStep().label ?? '';

/** Takes the last change back. @returns {{ refused: string, label: string }} */
export function undo() {
  const { operation, label = '', history, refused = '' } = lastStep();
  if (refused) return { refused, label };
  const entry = openEntry();
  entry.history = history;
  return { refused: holder.change(entry.id, operation) ? '' : 'gone', label };
}
