// @ts-check

import { matchScore } from './tours.js';

/**
 * @typedef {{ id: string, name: string, tourIds: string[], coverUrl?: string, updatedAt: string }} Summary
 */

/**
 * How many of these tours a collection holds, for a tick, a dash or neither.
 *
 * @param {{ tourIds: string[] }} collection
 * @param {string[]} tourIds
 * @returns {'all' | 'some' | 'none'}
 */
export function holding(collection, tourIds) {
  const count = tourIds.filter((tourId) => collection.tourIds.includes(tourId)).length;
  if (count === 0) return 'none';
  return count === tourIds.length ? 'all' : 'some';
}

/** @param {Summary[]} collections @param {string} search */
export const searchCollections = (collections, search) =>
  collections.filter(({ name }) => matchScore(search, name).matched);

/** The list as the API orders it, with this one new or changed. @param {Summary[]} collections @param {Summary} changed */
export const withCollection = (collections, changed) =>
  [...withoutCollection(collections, changed.id), changed].sort((one, other) =>
    other.updatedAt.localeCompare(one.updatedAt),
  );

/** @param {Summary[]} collections @param {string} collectionId */
export const withoutCollection = (collections, collectionId) =>
  collections.filter(({ id }) => id !== collectionId);

/** Names a pending delete, for pendingKeys. @param {string} collectionId */
export const collectionKey = (collectionId) => `collection:${collectionId}`;
