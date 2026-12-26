// The trips this page has read, saved by themselves while they are changed, and what the screens of the
// open one read and change. Whatever is asked here is about the trip in `state.openCollectionId`.
import { remember, undoStep } from '../lib/tripHistory.js';
import { applyOperations, proposed, tripBody } from '../lib/tripOperations.js';
import { createDayRoutes } from '../lib/tripRoutes.js';
import { state } from './state.js';
import { announce, TRIP_CHANGED } from './events.js';
import { keptTrips } from './collectionKept.js';
import { removeSummary, showSummary } from './collectionSummaries.js';
import { createHolder, isBeingDeleted } from './heldDocuments.js';

/** @typedef {import('../lib/tripOperations.js').Operation} Operation */
/** @typedef {import('../lib/tripOperations.js').Refusal} Refusal */

const isOpen = (tripId) => tripId === state.openCollectionId;

function showInList({ id, queue, updatedAt }) {
  if (isBeingDeleted(id)) return;
  const { kind, name, startDate, days } = queue.status().document;
  showSummary({
    id,
    kind,
    name,
    ...(startDate && { startDate }),
    dayCount: days.length,
    tourCount: 0,
    tourIds: [],
    updatedAt,
  });
}

const holder = createHolder({
  kept: keptTrips,
  bodyOf: tripBody,
  applyOperations,
  partsOf: () => ({}),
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

/** A route that was asked for, whichever trip is open by now. @param {string} tripId @param {import('../lib/tripRoutes.js').Route} route */
export function learnRoute(tripId, route) {
  holder.held(tripId)?.routes.learnRoute(route);
  if (isOpen(tripId)) announce(TRIP_CHANGED);
}

/** @returns {{ state: import('../lib/saveQueue.js').State, problem: string, mergeKey: string }} what saving has to say */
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
