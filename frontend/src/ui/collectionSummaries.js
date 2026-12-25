import { withCollection, withoutCollection } from '../lib/collectionSummaries.js';
import { state } from './state.js';
import { announce, COLLECTIONS_CHANGED } from './events.js';

// The list of collections as the rider changed it, everywhere one of them is named.

export const summaryOf = (collectionId) => state.collections.find(({ id }) => id === collectionId);

/** @param {import('../lib/collectionSummaries.js').Summary} summary */
export function showSummary(summary) {
  const before = JSON.stringify(summaryOf(summary.id));
  if (before === JSON.stringify(summary)) return;
  state.collections = withCollection(state.collections, summary);
  announce(COLLECTIONS_CHANGED);
}

export function removeSummary(collectionId) {
  state.collections = withoutCollection(state.collections, collectionId);
  announce(COLLECTIONS_CHANGED);
}
