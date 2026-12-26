import { collectionKey } from '../lib/collectionSummaries.js';
import { createCollection } from './collectionRequests.js';
import { commitPending, pendingKeys } from './undoableAction.js';

const CONFLICT = 409;

/**
 * Stores a new collection or trip. The API counts a deleted one until its Undo window ends, so at the
 * limit that ends now.
 */
export async function addCollection(collection) {
  const outcome = await createCollection(collection);
  const removals = [...pendingKeys()].filter((key) => key.startsWith(collectionKey('')));
  if (outcome.status !== CONFLICT || removals.length === 0) return outcome;
  await commitPending(removals);
  return createCollection(collection);
}
