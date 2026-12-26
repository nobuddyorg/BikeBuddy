import { withCollection, withoutCollection } from '../lib/collectionSummaries.js';
import { state } from './state.js';
import { announce, COLLECTIONS_CHANGED } from './events.js';

// The lists of collections and of trips as the rider changed them, everywhere one of them is named.

const everySummary = () => [...state.collections, ...state.trips];

/** Of a collection or a trip. @param {string} collectionId */
export const summaryOf = (collectionId) => everySummary().find(({ id }) => id === collectionId);

/** @param {import('../lib/collectionSummaries.js').Summary & { kind: string }} summary with its fields in the API's order */
export function showSummary(summary) {
  const before = JSON.stringify(summaryOf(summary.id));
  if (before === JSON.stringify(summary)) return;
  const list = summary.kind === 'trip' ? 'trips' : 'collections';
  state[list] = withCollection(state[list], summary);
  announce(COLLECTIONS_CHANGED);
}

export function removeSummary(collectionId) {
  state.collections = withoutCollection(state.collections, collectionId);
  state.trips = withoutCollection(state.trips, collectionId);
  announce(COLLECTIONS_CHANGED);
}
